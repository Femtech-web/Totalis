#![no_std]

//! Settles one payment request in the two cases a classic Stellar transaction cannot: when part of
//! it is borrowed, and when the merchant is paid on another chain.
//!
//! The contract never holds funds and settles each request at most once.

mod blend;
mod cctp;
#[cfg(test)]
mod test;

use blend::{BlendPoolClient, Request, REQUEST_BORROW, REQUEST_SUPPLY_COLLATERAL};
use cctp::TokenMessengerClient;
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, xdr::ToXdr, Address, BytesN, Env, IntoVal, Val, Vec,
};

const LEDGERS_PER_DAY: u32 = 17_280;
const RECEIPT_TTL: u32 = 120 * LEDGERS_PER_DAY;
/// A signed settlement is a quote. It must not stay executable for long.
const MAX_QUOTE_SECONDS: u64 = 15 * 60;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    QuoteExpired = 1,
    QuoteTooLong = 2,
    AlreadySettled = 3,
    InvalidAmount = 4,
    InvalidParty = 5,
    InexactSettlement = 6,
    UnexpectedPayerDebit = 7,
    InvalidPrecision = 8,
}

/// What the merchant asked for. Its hash is the duplicate-payment key.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Payment {
    pub request_id: BytesN<32>,
    pub merchant: Address,
    pub asset: Address,
    pub amount: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Collateral {
    pub asset: Address,
    pub amount: i128,
}

/// Credit the payer approved. `collateral` is empty when an existing position covers the loan.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Credit {
    pub pool: Address,
    pub borrow: i128,
    pub collateral: Vec<Collateral>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receipt {
    pub payer: Address,
    pub amount: i128,
    pub borrowed: i128,
    pub pool: Address,
    pub settled_at: u64,
    pub ledger: u32,
}

/// A payment the merchant receives as USDC on another chain, through Circle's CCTP.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RemotePayment {
    pub request_id: BytesN<32>,
    /// Circle's number for the destination chain.
    pub domain: u32,
    /// The merchant's address there, left-padded to 32 bytes.
    pub recipient: BytesN<32>,
    pub asset: Address,
    pub amount: i128,
}

/// Proof that the payer's side is done. The merchant is paid once the destination chain mints.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Departure {
    pub payer: Address,
    pub amount: i128,
    pub max_fee: i128,
    pub departed_at: u64,
    pub ledger: u32,
}

#[contracttype]
enum DataKey {
    Receipt(BytesN<32>),
    Departure(BytesN<32>),
}

#[contractevent(topics = ["totalis", "settled"])]
pub struct Settled {
    #[topic]
    pub request_id: BytesN<32>,
    #[topic]
    pub merchant: Address,
    pub payer: Address,
    pub asset: Address,
    pub amount: i128,
    pub borrowed: i128,
}

#[contractevent(topics = ["totalis", "departed"])]
pub struct Departed {
    #[topic]
    pub request_id: BytesN<32>,
    #[topic]
    pub payer: Address,
    pub domain: u32,
    pub recipient: BytesN<32>,
    pub amount: i128,
    pub max_fee: i128,
}

#[contract]
pub struct Settlement;

#[contractimpl]
impl Settlement {
    /// Pays `payment` with `from_balance` of the payer's own funds plus `credit.borrow`.
    ///
    /// Reverts, leaving balances, collateral and debt untouched, unless the merchant receives
    /// exactly `payment.amount` and the payer is debited exactly what they approved.
    ///
    /// `once` is the account a balance-funded payment of this request would have created. If it
    /// exists, the request is already settled.
    pub fn settle(
        env: Env,
        payer: Address,
        payment: Payment,
        from_balance: i128,
        credit: Credit,
        once: Address,
        deadline: u64,
    ) -> Receipt {
        payer.require_auth();
        let now = Self::require_open_quote(&env, deadline);
        if payer == payment.merchant || credit.pool == payment.merchant {
            panic_with_error!(&env, Error::InvalidParty);
        }
        if from_balance < 0
            || credit.borrow <= 0
            || from_balance.checked_add(credit.borrow) != Some(payment.amount)
        {
            panic_with_error!(&env, Error::InvalidAmount);
        }

        let key = DataKey::Receipt(Self::receipt_key(&env, payment.clone()));
        if env.storage().persistent().has(&key) || once.exists() {
            panic_with_error!(&env, Error::AlreadySettled);
        }

        let token = TokenClient::new(&env, &payment.asset);
        let merchant_before = token.balance(&payment.merchant);
        let payer_before = token.balance(&payer);

        if from_balance > 0 {
            token.transfer(&payer, &payment.merchant, &from_balance);
        }

        let mut requests = Vec::new(&env);
        let mut same_asset_collateral = 0i128;
        for item in credit.collateral.iter() {
            if item.amount <= 0 {
                panic_with_error!(&env, Error::InvalidAmount);
            }
            if item.asset == payment.asset {
                same_asset_collateral += item.amount;
            }
            requests.push_back(Request {
                request_type: REQUEST_SUPPLY_COLLATERAL,
                address: item.asset,
                amount: item.amount,
            });
        }
        requests.push_back(Request {
            request_type: REQUEST_BORROW,
            address: payment.asset.clone(),
            amount: credit.borrow,
        });
        BlendPoolClient::new(&env, &credit.pool).submit(
            &payer,
            &payer,
            &payment.merchant,
            &requests,
        );

        if token.balance(&payment.merchant) - merchant_before != payment.amount {
            panic_with_error!(&env, Error::InexactSettlement);
        }
        if payer_before - token.balance(&payer) != from_balance + same_asset_collateral {
            panic_with_error!(&env, Error::UnexpectedPayerDebit);
        }

        let receipt = Receipt {
            payer: payer.clone(),
            amount: payment.amount,
            borrowed: credit.borrow,
            pool: credit.pool,
            settled_at: now,
            ledger: env.ledger().sequence(),
        };
        Self::record(&env, &key, &receipt);

        Settled {
            request_id: payment.request_id,
            merchant: payment.merchant,
            payer,
            asset: payment.asset,
            amount: payment.amount,
            borrowed: credit.borrow,
        }
        .publish(&env);

        receipt
    }

    /// Burns the payer's USDC here so Circle mints `payment.amount` to the merchant elsewhere.
    ///
    /// `max_fee` is burned on top and pays for delivery, so the merchant receives the full amount.
    /// This is final for the payer and only the first half for the merchant.
    ///
    /// `allowance_ledger` is when the bridge's allowance lapses. It is an argument because the
    /// payer signs it, so it cannot depend on the ledger that includes the payment. The allowance
    /// is spent in full here either way.
    #[allow(clippy::too_many_arguments)]
    pub fn settle_remote(
        env: Env,
        payer: Address,
        payment: RemotePayment,
        messenger: Address,
        max_fee: i128,
        allowance_ledger: u32,
        deadline: u64,
    ) -> Departure {
        payer.require_auth();
        let now = Self::require_open_quote(&env, deadline);
        if payment.amount <= 0 || max_fee < 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        if payment.recipient == BytesN::from_array(&env, &[0; 32]) {
            panic_with_error!(&env, Error::InvalidParty);
        }
        // CCTP carries six decimals. A seventh would silently stay behind.
        if payment.amount % 10 != 0 || max_fee % 10 != 0 {
            panic_with_error!(&env, Error::InvalidPrecision);
        }
        let Some(total) = payment.amount.checked_add(max_fee) else {
            panic_with_error!(&env, Error::InvalidAmount);
        };

        let key = DataKey::Departure(Self::receipt_key(&env, payment.clone()));
        if env.storage().persistent().has(&key) {
            panic_with_error!(&env, Error::AlreadySettled);
        }

        let token = TokenClient::new(&env, &payment.asset);
        let payer_before = token.balance(&payer);
        token.approve(&payer, &messenger, &total, &allowance_ledger);
        TokenMessengerClient::new(&env, &messenger).deposit_for_burn_with_hook(
            &payer,
            &total,
            &payment.domain,
            &payment.recipient,
            &payment.asset,
            &BytesN::from_array(&env, &[0; 32]),
            &max_fee,
            &cctp::FINALIZED,
            &cctp::hook_data(&env, &payment.request_id),
        );
        if payer_before - token.balance(&payer) != total {
            panic_with_error!(&env, Error::UnexpectedPayerDebit);
        }

        let departure = Departure {
            payer: payer.clone(),
            amount: payment.amount,
            max_fee,
            departed_at: now,
            ledger: env.ledger().sequence(),
        };
        Self::record(&env, &key, &departure);

        Departed {
            request_id: payment.request_id,
            payer,
            domain: payment.domain,
            recipient: payment.recipient,
            amount: payment.amount,
            max_fee,
        }
        .publish(&env);

        departure
    }

    /// The receipt for a payment settled here, if any.
    pub fn receipt(env: Env, payment: Payment) -> Option<Receipt> {
        let key = DataKey::Receipt(Self::receipt_key(&env, payment));
        env.storage().persistent().get(&key)
    }

    /// The record of a payment sent to another chain from here, if any.
    pub fn departure(env: Env, payment: RemotePayment) -> Option<Departure> {
        let key = DataKey::Departure(Self::receipt_key(&env, payment));
        env.storage().persistent().get(&key)
    }
}

impl Settlement {
    fn require_open_quote(env: &Env, deadline: u64) -> u64 {
        let now = env.ledger().timestamp();
        if now > deadline {
            panic_with_error!(env, Error::QuoteExpired);
        }
        if deadline - now > MAX_QUOTE_SECONDS {
            panic_with_error!(env, Error::QuoteTooLong);
        }
        now
    }

    /// Hashing every field, not only the request id, stops someone from blocking a request by
    /// settling the same id with a different merchant or amount.
    fn receipt_key<T: ToXdr>(env: &Env, payment: T) -> BytesN<32> {
        env.crypto().sha256(&payment.to_xdr(env)).to_bytes()
    }

    fn record<T: IntoVal<Env, Val>>(env: &Env, key: &DataKey, value: &T) {
        let storage = env.storage().persistent();
        storage.set(key, value);
        storage.extend_ttl(key, RECEIPT_TTL, RECEIPT_TTL);
    }
}

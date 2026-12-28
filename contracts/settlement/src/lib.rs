#![no_std]

//! Settles one payment request from a payer's own balance plus credit they explicitly approved.
//!
//! The contract never holds funds. It exists because a classic Stellar transaction cannot contain
//! a contract call next to other operations: composing "spend my balance" and "borrow the rest"
//! atomically needs a single contract invocation.

mod blend;
#[cfg(test)]
mod test;

use blend::{BlendPoolClient, Request, REQUEST_BORROW, REQUEST_SUPPLY_COLLATERAL};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, xdr::ToXdr, Address, BytesN, Env, Vec,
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

#[contracttype]
enum DataKey {
    Receipt(BytesN<32>),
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

#[contract]
pub struct Settlement;

#[contractimpl]
impl Settlement {
    /// Pays `payment` with `from_balance` of the payer's own funds plus `credit.borrow`.
    ///
    /// Reverts, leaving balances, collateral and debt untouched, unless the merchant receives
    /// exactly `payment.amount` and the payer is debited exactly what they approved.
    pub fn settle(
        env: Env,
        payer: Address,
        payment: Payment,
        from_balance: i128,
        credit: Credit,
        deadline: u64,
    ) -> Receipt {
        payer.require_auth();

        let now = env.ledger().timestamp();
        if now > deadline {
            panic_with_error!(&env, Error::QuoteExpired);
        }
        if deadline - now > MAX_QUOTE_SECONDS {
            panic_with_error!(&env, Error::QuoteTooLong);
        }
        if payer == payment.merchant || credit.pool == payment.merchant {
            panic_with_error!(&env, Error::InvalidParty);
        }
        if from_balance < 0
            || credit.borrow <= 0
            || from_balance.checked_add(credit.borrow) != Some(payment.amount)
        {
            panic_with_error!(&env, Error::InvalidAmount);
        }

        let key = DataKey::Receipt(Self::payment_key(&env, &payment));
        if env.storage().persistent().has(&key) {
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
        env.storage().persistent().set(&key, &receipt);
        env.storage()
            .persistent()
            .extend_ttl(&key, RECEIPT_TTL, RECEIPT_TTL);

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

    /// The receipt for a payment settled here, if any.
    pub fn receipt(env: Env, payment: Payment) -> Option<Receipt> {
        let key = DataKey::Receipt(Self::payment_key(&env, &payment));
        env.storage().persistent().get(&key)
    }
}

impl Settlement {
    /// Hashing every field, not only the request id, stops someone from blocking a request by
    /// settling the same id with a different merchant or amount.
    fn payment_key(env: &Env, payment: &Payment) -> BytesN<32> {
        env.crypto().sha256(&payment.clone().to_xdr(env)).to_bytes()
    }
}

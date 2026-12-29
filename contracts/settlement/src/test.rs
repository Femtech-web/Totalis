extern crate std;

use crate::blend::{Positions, Request, REQUEST_BORROW, REQUEST_SUPPLY_COLLATERAL};
use crate::{Collateral, Credit, Error, Payment, RemotePayment, Settlement, SettlementClient};
use soroban_sdk::{
    contract, contractimpl, contracttype,
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Bytes, BytesN, Env, Map, Vec,
};

const UNIT: i128 = 10_000_000;
const NOW: u64 = 1_800_000_000;

#[contracttype]
enum PoolKey {
    Skim,
    Reject,
    Debt(Address),
}

/// Stands in for a Blend pool: pulls collateral from `spender`, sends the loan to `to`, and can be
/// told to misbehave so the settlement checks are exercised.
#[contract]
struct MockPool;

#[contractimpl]
impl MockPool {
    pub fn set_skim(env: Env, amount: i128) {
        env.storage().instance().set(&PoolKey::Skim, &amount);
    }

    pub fn set_reject(env: Env, reject: bool) {
        env.storage().instance().set(&PoolKey::Reject, &reject);
    }

    pub fn debt(env: Env, user: Address) -> i128 {
        env.storage().persistent().get(&PoolKey::Debt(user)).unwrap_or(0)
    }

    pub fn submit(
        env: Env,
        from: Address,
        spender: Address,
        to: Address,
        requests: Vec<Request>,
    ) -> Positions {
        spender.require_auth();
        let pool = env.current_contract_address();
        let skim: i128 = env.storage().instance().get(&PoolKey::Skim).unwrap_or(0);
        for request in requests.iter() {
            let token = TokenClient::new(&env, &request.address);
            match request.request_type {
                REQUEST_SUPPLY_COLLATERAL => token.transfer(&spender, &pool, &request.amount),
                REQUEST_BORROW => {
                    token.transfer(&pool, &to, &(request.amount - skim));
                    let key = PoolKey::Debt(from.clone());
                    let debt: i128 = env.storage().persistent().get(&key).unwrap_or(0);
                    env.storage().persistent().set(&key, &(debt + request.amount));
                }
                _ => panic!("unsupported request"),
            }
        }
        if env.storage().instance().get(&PoolKey::Reject).unwrap_or(false) {
            panic!("health factor too low");
        }
        Positions {
            liabilities: Map::new(&env),
            collateral: Map::new(&env),
            supply: Map::new(&env),
        }
    }
}

#[contracttype]
enum BridgeKey {
    Keep,
    Hook,
}

/// Stands in for Circle's bridge: takes the allowance it was given and remembers the message.
#[contract]
struct MockMessenger;

#[contractimpl]
impl MockMessenger {
    pub fn set_keep(env: Env, amount: i128) {
        env.storage().instance().set(&BridgeKey::Keep, &amount);
    }

    pub fn hook(env: Env) -> Bytes {
        env.storage().instance().get(&BridgeKey::Hook).unwrap()
    }

    #[allow(clippy::too_many_arguments)]
    pub fn deposit_for_burn_with_hook(
        env: Env,
        caller: Address,
        amount: i128,
        _destination_domain: u32,
        _mint_recipient: BytesN<32>,
        burn_token: Address,
        _destination_caller: BytesN<32>,
        max_fee: i128,
        _min_finality_threshold: u32,
        hook_data: Bytes,
    ) {
        caller.require_auth();
        assert!(max_fee < amount);
        let bridge = env.current_contract_address();
        let keep: i128 = env.storage().instance().get(&BridgeKey::Keep).unwrap_or(0);
        TokenClient::new(&env, &burn_token).transfer_from(
            &bridge,
            &caller,
            &bridge,
            &(amount - keep),
        );
        env.storage().instance().set(&BridgeKey::Hook, &hook_data);
    }
}

/// A valid account address with no account behind it, as before any payment of a request.
fn absent_account(env: &Env) -> Address {
    Address::from_str(env, "GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZ")
}

struct Setup<'a> {
    env: Env,
    client: SettlementClient<'a>,
    pool: MockPoolClient<'a>,
    usdc: TokenClient<'a>,
    xlm: TokenClient<'a>,
    payer: Address,
    merchant: Address,
    once: Address,
}

impl Setup<'_> {
    fn payment(&self, amount: i128) -> Payment {
        Payment {
            request_id: BytesN::from_array(&self.env, &[7; 32]),
            merchant: self.merchant.clone(),
            asset: self.usdc.address.clone(),
            amount,
        }
    }

    fn credit(&self, borrow: i128, collateral: i128) -> Credit {
        let collateral = if collateral > 0 {
            vec![&self.env, Collateral { asset: self.xlm.address.clone(), amount: collateral }]
        } else {
            vec![&self.env]
        };
        Credit { pool: self.pool.address.clone(), borrow, collateral }
    }

    fn assert_untouched(&self) {
        assert_eq!(self.usdc.balance(&self.payer), 4 * UNIT);
        assert_eq!(self.xlm.balance(&self.payer), 100 * UNIT);
        assert_eq!(self.usdc.balance(&self.merchant), 0);
        assert_eq!(self.pool.debt(&self.payer), 0);
    }
}

fn setup<'a>() -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(NOW);

    let admin = Address::generate(&env);
    let usdc = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let xlm = env.register_stellar_asset_contract_v2(admin).address();
    let pool = env.register(MockPool, ());
    let settlement = env.register(Settlement, ());
    let payer = Address::generate(&env);
    let merchant = Address::generate(&env);

    StellarAssetClient::new(&env, &usdc).mint(&payer, &(4 * UNIT));
    StellarAssetClient::new(&env, &usdc).mint(&pool, &(1_000 * UNIT));
    StellarAssetClient::new(&env, &xlm).mint(&payer, &(100 * UNIT));

    Setup {
        client: SettlementClient::new(&env, &settlement),
        pool: MockPoolClient::new(&env, &pool),
        usdc: TokenClient::new(&env, &usdc),
        xlm: TokenClient::new(&env, &xlm),
        payer,
        merchant,
        once: absent_account(&env),
        env,
    }
}

#[test]
fn settles_exactly_from_balance_and_credit() {
    let s = setup();
    let payment = s.payment(10 * UNIT);
    let receipt =
        s.client.settle(&s.payer, &payment, &(4 * UNIT), &s.credit(6 * UNIT, 50 * UNIT), &s.once, &(NOW + 60));

    assert_eq!(s.usdc.balance(&s.merchant), 10 * UNIT);
    assert_eq!(s.usdc.balance(&s.payer), 0);
    assert_eq!(s.xlm.balance(&s.payer), 50 * UNIT);
    assert_eq!(s.pool.debt(&s.payer), 6 * UNIT);
    assert_eq!(receipt.borrowed, 6 * UNIT);
    assert_eq!(s.client.receipt(&payment), Some(receipt));
    assert_eq!(s.usdc.balance(&s.client.address), 0);
}

#[test]
fn settles_entirely_from_existing_borrowing_capacity() {
    let s = setup();
    s.client.settle(&s.payer, &s.payment(3 * UNIT), &0, &s.credit(3 * UNIT, 0), &s.once, &(NOW + 60));
    assert_eq!(s.usdc.balance(&s.merchant), 3 * UNIT);
    assert_eq!(s.usdc.balance(&s.payer), 4 * UNIT);
}

#[test]
fn rejects_a_second_settlement_of_the_same_request() {
    let s = setup();
    let credit = s.credit(UNIT, 0);
    let payment = s.payment(2 * UNIT);
    s.client.settle(&s.payer, &payment, &UNIT, &credit, &s.once, &(NOW + 60));
    let second = s.client.try_settle(&s.payer, &payment, &UNIT, &credit, &s.once, &(NOW + 60));
    assert_eq!(second, Err(Ok(Error::AlreadySettled.into())));
    assert_eq!(s.usdc.balance(&s.merchant), 2 * UNIT);
}

#[test]
fn settling_an_id_with_other_terms_does_not_block_the_real_request() {
    let s = setup();
    s.client.settle(&s.payer, &s.payment(UNIT), &0, &s.credit(UNIT, 0), &s.once, &(NOW + 60));
    s.client.settle(&s.payer, &s.payment(2 * UNIT), &0, &s.credit(2 * UNIT, 0), &s.once, &(NOW + 60));
    assert_eq!(s.usdc.balance(&s.merchant), 3 * UNIT);
}

#[test]
fn an_expired_quote_changes_nothing() {
    let s = setup();
    let result = s.client.try_settle(
        &s.payer,
        &s.payment(10 * UNIT),
        &(4 * UNIT),
        &s.credit(6 * UNIT, 50 * UNIT),
        &s.once,
        &(NOW - 1),
    );
    assert_eq!(result, Err(Ok(Error::QuoteExpired.into())));
    s.assert_untouched();
}

#[test]
fn a_long_lived_quote_is_refused() {
    let s = setup();
    let result = s.client.try_settle(
        &s.payer,
        &s.payment(10 * UNIT),
        &(4 * UNIT),
        &s.credit(6 * UNIT, 50 * UNIT),
        &s.once,
        &(NOW + 3_600),
    );
    assert_eq!(result, Err(Ok(Error::QuoteTooLong.into())));
}

#[test]
fn a_rejected_loan_leaves_no_debt_collateral_or_partial_payment() {
    let s = setup();
    s.pool.set_reject(&true);
    let result = s.client.try_settle(
        &s.payer,
        &s.payment(10 * UNIT),
        &(4 * UNIT),
        &s.credit(6 * UNIT, 50 * UNIT),
        &s.once, &(NOW + 60),
    );
    assert!(result.is_err());
    s.assert_untouched();
}

#[test]
fn a_short_loan_reverts_the_whole_payment() {
    let s = setup();
    s.pool.set_skim(&1);
    let result = s.client.try_settle(
        &s.payer,
        &s.payment(10 * UNIT),
        &(4 * UNIT),
        &s.credit(6 * UNIT, 50 * UNIT),
        &s.once, &(NOW + 60),
    );
    assert_eq!(result, Err(Ok(Error::InexactSettlement.into())));
    s.assert_untouched();
}

#[test]
fn amounts_must_add_up_to_the_request() {
    let s = setup();
    for (own, borrow) in [(4 * UNIT, 5 * UNIT), (-UNIT, 11 * UNIT), (10 * UNIT, 0), (i128::MAX, 1)] {
        let result = s.client.try_settle(
            &s.payer,
            &s.payment(10 * UNIT),
            &own,
            &s.credit(borrow, 0),
            &s.once, &(NOW + 60),
        );
        assert_eq!(result, Err(Ok(Error::InvalidAmount.into())));
    }
    s.assert_untouched();
}

#[test]
#[should_panic(expected = "Error(Auth, InvalidAction)")]
fn only_the_payer_can_authorize() {
    let s = setup();
    s.env.set_auths(&[]);
    s.client.settle(&s.payer, &s.payment(UNIT), &0, &s.credit(UNIT, 0), &s.once, &(NOW + 60));
}

#[test]
fn credit_is_refused_when_balances_already_paid() {
    let s = setup();
    let result = s.client.try_settle(
        &s.payer,
        &s.payment(10 * UNIT),
        &(4 * UNIT),
        &s.credit(6 * UNIT, 50 * UNIT),
        // Any address that exists on the ledger.
        &s.pool.address,
        &(NOW + 60),
    );
    assert_eq!(result, Err(Ok(Error::AlreadySettled.into())));
    s.assert_untouched();
}

fn remote(s: &Setup, amount: i128) -> RemotePayment {
    RemotePayment {
        request_id: BytesN::from_array(&s.env, &[7; 32]),
        domain: 6,
        recipient: BytesN::from_array(&s.env, &[9; 32]),
        asset: s.usdc.address.clone(),
        amount,
    }
}

#[test]
fn a_remote_payment_burns_the_amount_and_the_delivery_fee_once() {
    let s = setup();
    let bridge = MockMessengerClient::new(&s.env, &s.env.register(MockMessenger, ()));
    let payment = remote(&s, 3 * UNIT);
    let departure =
        s.client.settle_remote(&s.payer, &payment, &bridge.address, &600_000, &100, &(NOW + 60));

    assert_eq!(s.usdc.balance(&s.payer), UNIT - 600_000);
    assert_eq!(s.usdc.allowance(&s.payer, &bridge.address), 0);
    assert_eq!(s.client.departure(&payment), Some(departure));

    let hook = bridge.hook();
    assert_eq!(hook.len(), 64);
    assert_eq!(hook.slice(0..12), Bytes::from_slice(&s.env, b"cctp-forward"));
    assert_eq!(hook.slice(12..32), Bytes::from_array(&s.env, &[0; 20]));
    assert_eq!(hook.slice(32..64), Bytes::from_array(&s.env, &[7; 32]));

    let second =
        s.client.try_settle_remote(&s.payer, &payment, &bridge.address, &0, &100, &(NOW + 60));
    assert_eq!(second, Err(Ok(Error::AlreadySettled.into())));
}

#[test]
fn a_remote_payment_reverts_unless_the_whole_amount_leaves() {
    let s = setup();
    let bridge = MockMessengerClient::new(&s.env, &s.env.register(MockMessenger, ()));
    bridge.set_keep(&10);
    let result = s.client.try_settle_remote(
        &s.payer,
        &remote(&s, 3 * UNIT),
        &bridge.address,
        &600_000,
        &100,
        &(NOW + 60),
    );
    assert_eq!(result, Err(Ok(Error::UnexpectedPayerDebit.into())));
    assert_eq!(s.usdc.balance(&s.payer), 4 * UNIT);
    assert_eq!(s.client.departure(&remote(&s, 3 * UNIT)), None);
}

#[test]
fn a_remote_payment_refuses_a_seventh_decimal_a_missing_recipient_and_old_quotes() {
    let s = setup();
    let bridge = s.env.register(MockMessenger, ());
    let nobody = RemotePayment { recipient: BytesN::from_array(&s.env, &[0; 32]), ..remote(&s, UNIT) };
    for (payment, fee, deadline, error) in [
        (remote(&s, UNIT + 1), 0, NOW + 60, Error::InvalidPrecision),
        (remote(&s, UNIT), 5, NOW + 60, Error::InvalidPrecision),
        (remote(&s, 0), 0, NOW + 60, Error::InvalidAmount),
        (nobody, 0, NOW + 60, Error::InvalidParty),
        (remote(&s, UNIT), 0, NOW - 1, Error::QuoteExpired),
    ] {
        let result = s.client.try_settle_remote(&s.payer, &payment, &bridge, &fee, &100, &deadline);
        assert_eq!(result, Err(Ok(error.into())));
    }
    assert_eq!(s.usdc.balance(&s.payer), 4 * UNIT);
}

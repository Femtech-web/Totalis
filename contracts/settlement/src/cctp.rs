//! The part of Circle's CCTP v2 `TokenMessengerMinter` interface this contract calls.

use soroban_sdk::{contractclient, Address, Bytes, BytesN, Env};

/// Attest only once the burn is final. Stellar finalizes every ledger, so this adds no delay.
pub const FINALIZED: u32 = 2_000;

#[allow(dead_code)]
#[allow(clippy::too_many_arguments)]
#[contractclient(name = "TokenMessengerClient")]
pub trait TokenMessenger {
    fn deposit_for_burn_with_hook(
        env: Env,
        caller: Address,
        amount: i128,
        destination_domain: u32,
        mint_recipient: BytesN<32>,
        burn_token: Address,
        destination_caller: BytesN<32>,
        max_fee: i128,
        min_finality_threshold: u32,
        hook_data: Bytes,
    );
}

/// Asks Circle to deliver the mint, then carries the request id to the destination chain, so the
/// merchant can match the money to the order there. The header is a 24-byte name, a four-byte
/// version and a four-byte length, both zero. Whatever follows it is ours.
pub fn hook_data(env: &Env, request_id: &BytesN<32>) -> Bytes {
    let mut header = [0u8; 32];
    header[..12].copy_from_slice(b"cctp-forward");
    let mut data = Bytes::from_array(env, &header);
    data.append(request_id.as_ref());
    data
}

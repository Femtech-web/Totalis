import { sha256 } from "@noble/hashes/sha2";
import { hexToBytes, utf8ToBytes } from "@noble/hashes/utils";
import { Keypair, Operation, type xdr } from "@stellar/stellar-sdk";
import { requestId, type PaymentRequest } from "../requests/request";

const DOMAIN = "totalis:once:v1:";
export const ONCE_OPERATIONS = 4;

/**
 * The account that marks a request as settled.
 *
 * Its key is derived from the request, so every payment of the same request must create the same
 * account, inside the same transaction as the payment. Stellar creates an account only once, so
 * the second payment fails as a whole and moves nothing. The key is public knowledge and
 * worthless: the account is created empty and handed to the sponsor in the same transaction.
 */
export function onceKey(request: PaymentRequest): Keypair {
  const id = hexToBytes(requestId(request));
  return Keypair.fromRawEd25519Seed(Buffer.from(sha256(concat(utf8ToBytes(DOMAIN), id))));
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const joined = new Uint8Array(a.length + b.length);
  joined.set(a);
  joined.set(b, a.length);
  return joined;
}

/** After this moment no payment of the request is valid, so the sponsor can take the account back. */
export const onceDomain = (request: PaymentRequest) => `totalis-until-${request.expiresAt}`;

export function onceUntil(homeDomain: string | undefined): number | null {
  const match = /^totalis-until-(\d{1,12})$/.exec(homeDomain ?? "");
  return match ? Number(match[1]) : null;
}

export function onceOperations(request: PaymentRequest, sponsor: string): xdr.Operation[] {
  const once = onceKey(request).publicKey();
  return [
    Operation.beginSponsoringFutureReserves({ sponsoredId: once, source: sponsor }),
    Operation.createAccount({ destination: once, startingBalance: "0", source: sponsor }),
    Operation.setOptions({
      source: once,
      masterWeight: 0,
      homeDomain: onceDomain(request),
      signer: { ed25519PublicKey: sponsor, weight: 1 },
    }),
    Operation.endSponsoringFutureReserves({ source: once }),
  ];
}

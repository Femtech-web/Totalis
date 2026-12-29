import { StrKey } from "@stellar/stellar-sdk";
import { parseAmount, type Stroops } from "../amounts";
import type { NetworkConfig } from "../network";
import { requestId, type PaymentRequest } from "../requests/request";
import { remoteAccount, type EvmAddress, type RemoteChain } from "./chain";

/** CCTP carries USDC with six decimals, Stellar with seven. */
export const REMOTE_UNIT: Stroops = 10n;

/** Offsets in bytes: developers.circle.com/cctp/references/technical-guide#message-format */
const BODY = 148;
const HOOK = BODY + 228;

/** Stellar contract address as the 32 bytes other chains use for it. */
export const contractWord = (contract: string): string =>
  Buffer.from(StrKey.decodeContract(contract)).toString("hex");

export const evmWord = (address: string): string =>
  address.slice(2).toLowerCase().padStart(64, "0");

/**
 * Tells Circle's forwarder on Stellar which account to pay, then carries the request id, so the
 * merchant can match the money to the order. The forwarder ignores what follows the account.
 */
export function inboundHook(request: PaymentRequest): string {
  const account = Buffer.from(request.to, "utf8");
  const header = Buffer.alloc(32);
  header.writeUInt32BE(account.length, 28);
  return header.toString("hex") + account.toString("hex") + requestId(request);
}

export interface InboundTransfer {
  chain: RemoteChain;
  /** The account that paid, on its own chain. */
  payer: EvmAddress;
  /** What left the payer. */
  burned: Stroops;
  /** The least the merchant can receive from it. */
  guaranteed: Stroops;
}

/** The account a hook written by `inboundHook` pays, or null when somebody else wrote it. */
export function readHook(hook: string): string | null {
  const [header, account, id] = [hook.slice(0, 64), hook.slice(64, 176), hook.slice(176)];
  const address = Buffer.from(account, "hex").toString("utf8");
  const ours = parseInt(header, 16) === 56 && id.length === 64;
  return ours && StrKey.isValidEd25519PublicKey(address) ? address : null;
}

/** Reads a message that brings USDC to Stellar through Circle's forwarder, whoever it pays. */
export function readArrival(
  network: Pick<NetworkConfig, "bridge">,
  message: string,
): (InboundTransfer & { hook: string }) | null {
  const hex = message.replace(/^0x/, "").toLowerCase();
  if (hex.length < HOOK * 2) return null;
  const at = (start: number, length: number) => hex.slice(start * 2, (start + length) * 2);
  const units = (start: number) => BigInt(`0x${at(start, 32)}`) * REMOTE_UNIT;
  const forwarder = contractWord(network.bridge.forwarder);
  const chain = network.bridge.chains.find(({ domain }) => domain === parseInt(at(4, 4), 16));
  if (
    !chain ||
    parseInt(at(8, 4), 16) !== network.bridge.domain ||
    at(108, 32) !== forwarder ||
    at(BODY + 4, 32) !== evmWord(chain.usdc) ||
    at(BODY + 36, 32) !== forwarder
  ) {
    return null;
  }
  const burned = units(BODY + 68);
  return {
    chain,
    payer: `0x${at(BODY + 112, 20)}`,
    burned,
    guaranteed: burned - units(BODY + 132),
    hook: hex.slice(HOOK * 2),
  };
}

/** The same, but only if it pays this merchant, for this order, and enough. */
export function readInbound(
  network: Pick<NetworkConfig, "bridge">,
  request: PaymentRequest,
  message: string,
): InboundTransfer | null {
  const arrival = readArrival(network, message);
  if (!arrival) return null;
  const { hook, ...transfer } = arrival;
  const pays = hook === inboundHook(request) && transfer.guaranteed >= parseAmount(request.amount);
  return pays ? transfer : null;
}

export const inboundPayer = ({ chain, payer }: InboundTransfer): string =>
  remoteAccount(chain, payer);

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

/**
 * Reads a message that brings USDC to Stellar, and returns it only if it pays this request: from a
 * chain we know, through Circle's forwarder, to this merchant, for this order, and enough.
 */
export function readInbound(
  network: Pick<NetworkConfig, "bridge">,
  request: PaymentRequest,
  message: string,
): InboundTransfer | null {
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
    at(BODY + 36, 32) !== forwarder ||
    hex.slice(HOOK * 2) !== inboundHook(request)
  ) {
    return null;
  }
  const burned = units(BODY + 68);
  const guaranteed = burned - units(BODY + 132);
  if (guaranteed < parseAmount(request.amount)) return null;
  return { chain, payer: `0x${at(BODY + 112, 20)}`, burned, guaranteed };
}

export const inboundPayer = ({ chain, payer }: InboundTransfer): string =>
  remoteAccount(chain, payer);

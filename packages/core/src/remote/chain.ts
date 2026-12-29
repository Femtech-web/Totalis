import { keccak_256 } from "@noble/hashes/sha3";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import { TotalisError } from "../errors";

export type EvmAddress = `0x${string}`;

/** A chain where a merchant can be paid, or a customer can pay from, in Circle's USDC. */
export interface RemoteChain {
  name: string;
  /** EIP-155 chain id. It is part of the merchant's address, so networks cannot be mixed up. */
  chainId: number;
  /** Circle's own number for the chain. */
  domain: number;
  usdc: EvmAddress;
  /** Circle's contract that takes USDC leaving this chain. */
  tokenMessenger: EvmAddress;
  messageTransmitter: EvmAddress;
  rpcUrls: readonly string[];
  explorerUrl: string;
}

export interface BridgeConfig {
  /** Circle's number for Stellar. */
  domain: number;
  messenger: string;
  /** Circle's contract that mints USDC arriving on Stellar and passes it to an account. */
  forwarder: string;
  apiUrl: string;
  chains: readonly RemoteChain[];
}

export interface RemoteDestination {
  chain: RemoteChain;
  address: EvmAddress;
}

const PATTERN = /^eip155:(\d{1,10}):(0x[0-9a-fA-F]{40})$/;

export const isRemote = (to: string): boolean => to.startsWith("eip155:");

/** Mixed-case addresses carry a checksum. A wrong one means a typing mistake, so it is refused. */
export function parseEvmAddress(value: string): EvmAddress {
  if (!/^0x[0-9a-fA-F]{40}$/.test(value) || /^0x0{40}$/.test(value)) {
    throw new TotalisError("invalid_request", "That is not a valid Base address.");
  }
  const checked = checksum(value);
  const body = value.slice(2);
  const mixed = body !== body.toLowerCase() && body !== body.toUpperCase();
  if (mixed && checked !== value) {
    throw new TotalisError("invalid_request", "The Base address has a typing mistake in it.");
  }
  return checked;
}

function checksum(address: string): EvmAddress {
  const lower = address.slice(2).toLowerCase();
  const hash = bytesToHex(keccak_256(utf8ToBytes(lower)));
  const body = [...lower].map((c, i) => (parseInt(hash[i]!, 16) >= 8 ? c.toUpperCase() : c));
  return `0x${body.join("")}`;
}

/** CAIP-10 account id, for example eip155:8453:0x… */
export function remoteAccount(chain: RemoteChain, address: string): string {
  return `eip155:${chain.chainId}:${parseEvmAddress(address)}`;
}

export function parseRemoteAccount(
  chains: readonly RemoteChain[],
  account: string,
): RemoteDestination {
  const match = PATTERN.exec(account);
  const chain = match && chains.find(({ chainId }) => chainId === Number(match[1]));
  if (!chain) {
    throw new TotalisError("invalid_request", "The merchant's chain is not supported here.");
  }
  return { chain, address: parseEvmAddress(match[2]!) };
}

export async function evmCall<T>(
  chain: RemoteChain,
  method: string,
  params: readonly unknown[],
): Promise<T> {
  let failure: unknown;
  for (const url of chain.rpcUrls) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await response.json()) as { result?: T; error?: { message: string } };
      if (body.error) throw new Error(body.error.message);
      return body.result as T;
    } catch (error) {
      failure = error;
    }
  }
  throw new TotalisError("network_unavailable", `${chain.name} could not be reached.`, {
    cause: failure,
  });
}

const word = (hex: string) => hex.replace(/^0x/, "").toLowerCase().padStart(64, "0");

/** Circle can block an address from holding USDC. A mint to it would never complete. */
export async function assertRemoteCanReceive({ chain, address }: RemoteDestination): Promise<void> {
  const IS_BLACKLISTED = "0xfe575a87";
  if (address.toLowerCase() === chain.usdc.toLowerCase()) {
    throw new TotalisError("merchant_cannot_receive", "The merchant's address is a token.");
  }
  const blocked = await evmCall<string>(chain, "eth_call", [
    { to: chain.usdc, data: IS_BLACKLISTED + word(address) },
    "latest",
  ]);
  if (BigInt(blocked) !== 0n) {
    throw new TotalisError(
      "merchant_cannot_receive",
      `The merchant's address cannot receive USDC on ${chain.name}.`,
    );
  }
}

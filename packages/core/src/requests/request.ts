import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import { StrKey } from "@stellar/stellar-sdk";
import { parsePositiveAmount, toDecimal } from "../amounts";
import { parseAssetId, type AssetId } from "../assets/asset";
import { TotalisError } from "../errors";
import { NETWORKS } from "../network";
import { isRemote, parseRemoteAccount, remoteAccount } from "../remote/chain";

/** CCTP carries USDC with six decimals, Stellar with seven. */
const REMOTE_UNIT = 10n;

export interface PaymentRequest {
  version: 1;
  network: "testnet" | "mainnet";
  /**
   * Who must receive the money: a Stellar account, or an account on another chain written as
   * `eip155:<chain id>:0x…`, which is paid in USDC there.
   */
  to: string;
  asset: AssetId;
  /** Exact decimal amount, always seven places. */
  amount: string;
  title: string;
  /** The merchant's own order number. */
  reference: string;
  /** Unix seconds. */
  expiresAt: number;
  /** Makes two otherwise identical requests distinct. */
  nonce: string;
  merchantName?: string;
  returnUrl?: string;
}

export interface NewPaymentRequest {
  network: PaymentRequest["network"];
  to: string;
  asset: AssetId;
  amount: string;
  title: string;
  reference?: string;
  expiresInSeconds?: number;
  merchantName?: string;
  returnUrl?: string;
}

const DOMAIN = "totalis:request:v1:";
const DEFAULT_LIFETIME = 24 * 60 * 60;
export const MAX_LIFETIME = 90 * 24 * 60 * 60;
const MAX_TOKEN_LENGTH = 2_048;

const FIELDS = [
  "version",
  "network",
  "to",
  "asset",
  "amount",
  "title",
  "reference",
  "expiresAt",
  "nonce",
  "merchantName",
  "returnUrl",
] as const satisfies readonly (keyof PaymentRequest)[];

export function createRequest(input: NewPaymentRequest, now = Date.now()): PaymentRequest {
  const nonce = bytesToHex(crypto.getRandomValues(new Uint8Array(8)));
  const lifetime = input.expiresInSeconds ?? DEFAULT_LIFETIME;
  if (!Number.isInteger(lifetime) || lifetime <= 0 || lifetime > MAX_LIFETIME) {
    throw new TotalisError("invalid_request", "Expiry must be between one second and 90 days.");
  }
  return validateRequest({
    version: 1,
    network: input.network,
    to: input.to,
    asset: input.asset,
    amount: input.amount,
    title: input.title,
    reference: input.reference ?? nonce,
    expiresAt: Math.floor(now / 1000) + lifetime,
    nonce,
    ...(input.merchantName ? { merchantName: input.merchantName } : {}),
    ...(input.returnUrl ? { returnUrl: input.returnUrl } : {}),
  });
}

export function validateRequest(value: unknown): PaymentRequest {
  const fail = (message: string): never => {
    throw new TotalisError("invalid_request", message);
  };
  if (!value || typeof value !== "object") return fail("The payment request is not readable.");
  const input = value as Record<string, unknown>;
  const text = (key: string, max: number, optional = false): string => {
    const field = input[key];
    if (field === undefined && optional) return "";
    if (typeof field !== "string" || !field.trim() || field.length > max) {
      return fail(`The payment request has an invalid ${key}.`);
    }
    return field.trim();
  };

  if (input.version !== 1) fail("This payment request uses an unknown version.");
  if (input.network !== "testnet" && input.network !== "mainnet") fail("Unknown network.");
  const asset = parseAssetId(text("asset", 80));
  const amount = parsePositiveAmount(text("amount", 24));
  let to = text("to", 70);
  if (isRemote(to)) {
    const { bridge, circleUsdc } = NETWORKS[input.network as PaymentRequest["network"]];
    const { chain, address } = parseRemoteAccount(bridge.chains, to);
    to = remoteAccount(chain, address);
    if (asset !== circleUsdc) fail("Payments to another chain settle in Circle's USDC only.");
    if (amount % REMOTE_UNIT !== 0n) fail("USDC on another chain has at most six decimals.");
  } else {
    if (!StrKey.isValidEd25519PublicKey(to)) fail("The merchant address is not valid.");
    if (asset.endsWith(`:${to}`)) fail("The merchant cannot be the asset's own issuer.");
  }
  const expiresAt = input.expiresAt;
  if (typeof expiresAt !== "number" || !Number.isSafeInteger(expiresAt) || expiresAt <= 0) {
    return fail("The payment request has an invalid expiry.");
  }
  const nonce = text("nonce", 16);
  if (!/^[0-9a-f]{16}$/.test(nonce)) fail("The payment request has an invalid nonce.");
  const merchantName = text("merchantName", 60, true);
  const returnUrl = text("returnUrl", 500, true);
  if (returnUrl && !isSafeReturnUrl(returnUrl)) fail("The return address must use https.");

  return {
    version: 1,
    network: input.network as PaymentRequest["network"],
    to,
    asset,
    amount: toDecimal(amount),
    title: text("title", 120),
    reference: text("reference", 64),
    expiresAt,
    nonce,
    ...(merchantName ? { merchantName } : {}),
    ...(returnUrl ? { returnUrl } : {}),
  };
}

function isSafeReturnUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return url.protocol === "https:" || (url.protocol === "http:" && local);
  } catch {
    return false;
  }
}

function canonical(request: PaymentRequest): string {
  return JSON.stringify(FIELDS.map((field) => request[field] ?? null));
}

/**
 * The hash of every term. It travels in the payment itself, so a payment can only ever match the
 * exact request it was made for, and anyone can check that from the ledger.
 */
export function requestId(request: PaymentRequest): string {
  return bytesToHex(sha256(utf8ToBytes(DOMAIN + canonical(request))));
}

export function encodeRequest(request: PaymentRequest): string {
  const bytes = utf8ToBytes(canonical(request));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeRequest(token: string): PaymentRequest {
  let values: unknown;
  try {
    if (token.length > MAX_TOKEN_LENGTH) throw new Error("too long");
    const binary = atob(token.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    values = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (cause) {
    throw new TotalisError("invalid_request", "This payment link is damaged or incomplete.", {
      cause,
    });
  }
  if (!Array.isArray(values) || values.length !== FIELDS.length) {
    throw new TotalisError("invalid_request", "This payment link is damaged or incomplete.");
  }
  const fields = values;
  return validateRequest(
    Object.fromEntries(FIELDS.map((field, index) => [field, fields[index] ?? undefined])),
  );
}

export function isExpired(request: PaymentRequest, now = Date.now()): boolean {
  return now / 1000 >= request.expiresAt;
}

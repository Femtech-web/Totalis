import { Address, scValToNative, xdr } from "@stellar/stellar-sdk";
import { parseAmount, toDecimal, type Stroops } from "../amounts";
import { TotalisError } from "../errors";
import { getJson, HttpError } from "../http";
import type { NetworkConfig } from "../network";
import { findPayerOperation, readContractPayer } from "../reconciliation/records";
import { requestId, type PaymentRequest } from "../requests/request";
import { remotePaymentArgument } from "./build";
import { evmCall, parseRemoteAccount, type EvmAddress, type RemoteDestination } from "./chain";
import { REMOTE_UNIT } from "./message";

/**
 * How far a payment to another chain has got. Only `settled` means the merchant has the money.
 *
 * departed    the payer's USDC was burned on Stellar; Circle has not vouched for it yet
 * attested    Circle has signed for it and is delivering it
 * settled     the destination chain minted it to the merchant
 * undelivered Circle signed but nobody delivered it; anyone can, with `deliveryCall`
 */
export type RemoteStage = "departed" | "attested" | "settled" | "undelivered";

export interface RemoteReceipt {
  stage: RemoteStage;
  requestId: string;
  payer: string;
  /** The Stellar side. */
  source: { hash: string; ledger: number; at: string; burned: string; deliveryFee: string };
  /** Circle's message, once signed. */
  message?: { nonce: string; body: string; attestation: string };
  /** The destination side, read from that chain. Present only when settled. */
  destination?: {
    hash: string;
    block: number;
    at: string;
    received: string;
    /** False until the chain can no longer reorganise the block, about 20 minutes on Base. */
    final: boolean;
  };
}

interface HorizonOperation {
  type: string;
  source_account: string;
  transaction_hash: string;
  transaction_successful: boolean;
  created_at: string;
  parameters?: { type: string; value: string }[];
  transaction?: { ledger: number };
}

interface CircleMessage {
  status: string;
  message: string;
  attestation: string;
  eventNonce: string;
  forwardState?: string;
  forwardTxHash?: string;
  destinationMintTxHash?: string;
}

interface EvmReceipt {
  status: string;
  blockNumber: string;
  blockHash: string;
  logs: { address: string; topics: string[]; data: string }[];
}

const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const MESSAGE_RECEIVED = "0xff48c13eda96b1cceacc6b9edeedc9e9db9d6226afbc30146b720c19d3addb1c";
const ZERO_TOPIC = `0x${"0".repeat(64)}`;
/** Circle normally delivers within seconds of signing. After this, offer to deliver by hand. */
const DELIVERY_PATIENCE_MS = 5 * 60_000;

/** The Stellar half of a remote payment, checked argument by argument against the request. */
function matchDeparture(
  network: NetworkConfig,
  request: PaymentRequest,
  operation: HorizonOperation,
): Stroops | null {
  if (operation.type !== "invoke_host_function" || !operation.transaction_successful) return null;
  const [contract, method, , payment, messenger, fee] = (operation.parameters ?? []).map(
    ({ value }) => value,
  );
  if (!contract || !method || !payment || !messenger || !fee || !network.settlementContract) {
    return null;
  }
  const expected = [
    [contract, new Address(network.settlementContract).toScVal()],
    [method, xdr.ScVal.scvSymbol("settle_remote")],
    [payment, remotePaymentArgument(network, request)],
    [messenger, new Address(network.bridge.messenger).toScVal()],
  ] as const;
  if (expected.some(([actual, value]) => actual !== value.toXDR("base64"))) return null;
  return scValToNative(xdr.ScVal.fromXDR(fee, "base64")) as bigint;
}

/** Asks the settlement contract who paid, then finds their transaction. No hash needed. */
async function findDeparture(
  network: NetworkConfig,
  request: PaymentRequest,
): Promise<HorizonOperation | null> {
  const payer = await readContractPayer(
    network,
    "departure",
    remotePaymentArgument(network, request),
  );
  if (!payer) return null;
  return findPayerOperation<HorizonOperation>(
    network,
    payer,
    (operation) => matchDeparture(network, request, operation) !== null,
  );
}

async function loadDeparture(
  network: NetworkConfig,
  request: PaymentRequest,
  hash?: string,
): Promise<HorizonOperation | null> {
  if (!hash) return findDeparture(network, request);
  try {
    const page = await getJson<{ _embedded: { records: HorizonOperation[] } }>(
      `${network.horizonUrl}/transactions/${hash}/operations?join=transactions`,
    );
    return page._embedded.records[0] ?? null;
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
}

/** Circle signs what the message says, so the message itself is checked, not Circle's summary. */
export function messageMatches(
  network: NetworkConfig,
  request: PaymentRequest,
  { chain, address }: RemoteDestination,
  message: string,
): boolean {
  const hex = message.replace(/^0x/, "").toLowerCase();
  const at = (start: number, length: number) => hex.slice(start * 2, (start + length) * 2);
  const BODY = 148;
  const HOOK = BODY + 228;
  return (
    parseInt(at(4, 4), 16) === network.bridge.domain &&
    parseInt(at(8, 4), 16) === chain.domain &&
    at(BODY + 36, 32) === address.slice(2).toLowerCase().padStart(64, "0") &&
    at(HOOK + 32, 32) === requestId(request)
  );
}

export function readMint(
  request: PaymentRequest,
  { chain, address }: RemoteDestination,
  nonce: string,
  receipt: Pick<EvmReceipt, "status" | "logs">,
): Stroops | null {
  if (receipt.status !== "0x1") return null;
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const delivered = receipt.logs.some(
    (log) =>
      same(log.address, chain.messageTransmitter) &&
      log.topics[0] === MESSAGE_RECEIVED &&
      same(log.topics[2] ?? "", nonce),
  );
  if (!delivered) return null;
  const to = `0x${address.slice(2).toLowerCase().padStart(64, "0")}`;
  const units = receipt.logs
    .filter(
      (log) =>
        same(log.address, chain.usdc) &&
        log.topics[0] === TRANSFER &&
        log.topics[1] === ZERO_TOPIC &&
        same(log.topics[2] ?? "", to),
    )
    .reduce((sum, log) => sum + BigInt(log.data), 0n);
  const received = units * REMOTE_UNIT;
  return received >= parseAmount(request.amount) ? received : null;
}

/**
 * The state of a remote payment, rebuilt from Stellar, Circle and the destination chain every
 * time. Nothing is stored, so it can be resumed from any device with only the payment link.
 */
export async function trackRemotePayment(
  network: NetworkConfig,
  request: PaymentRequest,
  hash?: string,
  now = Date.now(),
): Promise<RemoteReceipt | null> {
  const destination = parseRemoteAccount(network.bridge.chains, request.to);
  const operation = await loadDeparture(network, request, hash);
  const fee = operation && matchDeparture(network, request, operation);
  if (!operation || fee === null) return null;

  const receipt: RemoteReceipt = {
    stage: "departed",
    requestId: requestId(request),
    payer: operation.source_account,
    source: {
      hash: operation.transaction_hash,
      ledger: operation.transaction?.ledger ?? 0,
      at: operation.created_at,
      burned: toDecimal(parseAmount(request.amount) + fee),
      deliveryFee: toDecimal(fee),
    },
  };

  const message = await loadMessage(network, operation.transaction_hash);
  if (!message || message.status !== "complete") return receipt;
  if (!messageMatches(network, request, destination, message.message)) return receipt;
  receipt.message = {
    nonce: message.eventNonce,
    body: message.message,
    attestation: message.attestation,
  };

  const mint = message.destinationMintTxHash ?? message.forwardTxHash;
  const minted = mint
    ? await evmCall<EvmReceipt | null>(destination.chain, "eth_getTransactionReceipt", [mint])
    : null;
  const received = minted && readMint(request, destination, message.eventNonce, minted);
  if (mint && minted && received) {
    const [block, settledHead] = await Promise.all([
      evmCall<{ timestamp: string }>(destination.chain, "eth_getBlockByHash", [
        minted.blockHash,
        false,
      ]),
      evmCall<{ number: string } | null>(destination.chain, "eth_getBlockByNumber", [
        "finalized",
        false,
      ]).catch(() => null),
    ]);
    return {
      ...receipt,
      stage: "settled",
      destination: {
        hash: mint,
        block: Number(minted.blockNumber),
        at: new Date(Number(block.timestamp) * 1000).toISOString(),
        received: toDecimal(received),
        final: settledHead ? BigInt(settledHead.number) >= BigInt(minted.blockNumber) : false,
      },
    };
  }

  const late = now - Date.parse(operation.created_at) > DELIVERY_PATIENCE_MS;
  const failed = message.forwardState === "FAILED";
  return { ...receipt, stage: failed || (late && !mint) ? "undelivered" : "attested" };
}

async function loadMessage(network: NetworkConfig, hash: string): Promise<CircleMessage | null> {
  try {
    const { messages } = await getJson<{ messages: CircleMessage[] }>(
      `${network.bridge.apiUrl}/v2/messages/${network.bridge.domain}?transactionHash=${hash}`,
    );
    return messages[0] ?? null;
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
}

/** The call that completes an undelivered payment. Anyone may send it; only the merchant is paid. */
export function deliveryCall(
  network: NetworkConfig,
  request: PaymentRequest,
  receipt: RemoteReceipt,
): { chainId: number; to: EvmAddress; data: `0x${string}` } {
  if (!receipt.message) {
    throw new TotalisError("bridge_unavailable", "Circle has not signed this payment yet.");
  }
  const { chain } = parseRemoteAccount(network.bridge.chains, request.to);
  const RECEIVE_MESSAGE = "57ecfd28";
  const word = (value: number) => value.toString(16).padStart(64, "0");
  const bytes = (hex: string) => {
    const body = hex.replace(/^0x/, "");
    return word(body.length / 2) + body.padEnd(Math.ceil(body.length / 64) * 64, "0");
  };
  const message = bytes(receipt.message.body);
  const attestation = bytes(receipt.message.attestation);
  return {
    chainId: chain.chainId,
    to: chain.messageTransmitter,
    data: `0x${RECEIVE_MESSAGE}${word(64)}${word(64 + message.length / 2)}${message}${attestation}`,
  };
}

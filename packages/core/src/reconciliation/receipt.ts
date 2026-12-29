import { bytesToHex } from "@noble/hashes/utils";
import { Address, scValToNative, xdr } from "@stellar/stellar-sdk";
import { parseAmount, toDecimal, type Stroops } from "../amounts";
import { getJson, HttpError } from "../http";
import type { NetworkConfig } from "../network";
import { MAX_LIFETIME, requestId, type PaymentRequest } from "../requests/request";
import { paymentArgument } from "../credit/build";
import { inboundPayer, readInbound, type InboundTransfer } from "../remote/message";
import { findOncePayment, findPayerOperation, readContractPayer } from "./records";

type ReceiptNetwork = Pick<
  NetworkConfig,
  "horizonUrl" | "rpcUrl" | "passphrase" | "settlementContract" | "bridge"
>;

export interface ReceiptLeg {
  asset: string;
  /** What this leg actually took from the customer. */
  spent: string;
  delivered: string;
}

export interface PaymentReceipt {
  requestId: string;
  hash: string;
  ledger: number;
  paidAt: string;
  /** A Stellar account, or an address on the chain the money came from, as `eip155:8453:0x…`. */
  payer: string;
  /** Who paid the network fee. Different from the payer when the payment was sponsored. */
  feePaidBy: string;
  feeCharged: string;
  /** `bridge` is USDC the customer sent from another chain. */
  method: "balances" | "credit" | "bridge";
  received: string;
  legs: ReceiptLeg[];
  /** Collateral locked in the lending pool as part of a credit payment. */
  locked: { asset: string; amount: string }[];
}

export type Verification =
  | {
      status: "paid";
      receipt: PaymentReceipt;
      /** Later payments of the same request. Owed back to whoever sent them. */
      duplicates?: PaymentReceipt[];
    }
  | { status: "not_found" }
  | { status: "mismatch"; reason: string };

interface HorizonTransaction {
  hash: string;
  ledger: number;
  created_at: string;
  source_account: string;
  fee_account: string;
  fee_charged: string;
  successful: boolean;
  memo_type: string;
  memo?: string;
}

interface HorizonOperation {
  type: string;
  from?: string;
  to?: string;
  amount?: string;
  asset_type?: string;
  asset_code?: string;
  asset_issuer?: string;
  source_amount?: string;
  source_asset_type?: string;
  source_asset_code?: string;
  source_asset_issuer?: string;
  transaction_successful: boolean;
  transaction_hash: string;
  transaction?: HorizonTransaction;
  parameters?: { type: string; value: string }[];
  asset_balance_changes?: {
    asset_type: string;
    asset_code?: string;
    asset_issuer?: string;
    type: string;
    from?: string;
    to?: string;
    amount: string;
  }[];
}

interface Page<T> {
  _embedded: { records: T[] };
  _links: { next?: { href: string } };
}

const PAGE_SIZE = 200;
const MAX_PAGES = 5;

function identify(type?: string, code?: string, issuer?: string): string {
  return type === "native" ? "native" : `${code}:${issuer}`;
}

function memoHex(transaction: HorizonTransaction): string | null {
  if (transaction.memo_type !== "hash" || !transaction.memo) return null;
  const binary = atob(transaction.memo);
  return Array.from(binary, (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
}

function carriesId(operation: HorizonOperation, id: string): boolean {
  if (operation.type !== "invoke_host_function") return false;
  const bytes = Uint8Array.from(id.match(/../g)!, (pair) => parseInt(pair, 16));
  const needle = String.fromCharCode(...bytes);
  return (operation.parameters ?? []).some(({ value }) => atob(value).includes(needle));
}

/**
 * Decides from ledger records alone whether one transaction paid a request: right id, right
 * merchant, right asset, exact amount. Nothing the browser or our server says is trusted.
 */
export function reconcile(
  request: PaymentRequest,
  transaction: HorizonTransaction,
  operations: readonly HorizonOperation[],
  network?: Pick<NetworkConfig, "settlementContract" | "bridge">,
): Verification {
  const id = requestId(request);
  if (!transaction.successful) return { status: "mismatch", reason: "The transaction failed." };

  const contract = operations.length === 1 && operations[0]!.type === "invoke_host_function";
  const inbound = contract && network ? readDelivery(network, request, operations[0]!) : null;
  if (contract && !inbound) {
    const settlement = network?.settlementContract;
    if (!settlement || !invokes(operations[0]!, settlement)) {
      return { status: "mismatch", reason: "The payment used an unknown contract." };
    }
    if (!carriesId(operations[0]!, id)) {
      return { status: "mismatch", reason: "The payment belongs to a different request." };
    }
  } else if (!contract && memoHex(transaction) !== id) {
    return { status: "mismatch", reason: "The payment belongs to a different request." };
  }

  let received: Stroops = 0n;
  const legs: ReceiptLeg[] = [];
  const locked: PaymentReceipt["locked"] = [];
  for (const operation of operations) {
    if (operation.type === "payment" || operation.type === "path_payment_strict_receive") {
      if (operation.to !== request.to) continue;
      const asset = identify(operation.asset_type, operation.asset_code, operation.asset_issuer);
      if (asset !== request.asset) continue;
      received += parseAmount(operation.amount!);
      legs.push(
        operation.type === "payment"
          ? { asset, spent: operation.amount!, delivered: operation.amount! }
          : {
              asset: identify(
                operation.source_asset_type,
                operation.source_asset_code,
                operation.source_asset_issuer,
              ),
              spent: operation.source_amount!,
              delivered: operation.amount!,
            },
      );
    }
    for (const change of operation.asset_balance_changes ?? []) {
      const asset = identify(change.asset_type, change.asset_code, change.asset_issuer);
      if (change.type !== "transfer") continue;
      if (change.from === transaction.source_account && change.to !== request.to) {
        locked.push({ asset, amount: change.amount });
      }
      if (asset !== request.asset) continue;
      if (change.from === request.to) received -= parseAmount(change.amount);
      if (change.to !== request.to) continue;
      received += parseAmount(change.amount);
      legs.push({
        asset: inbound || change.from === transaction.source_account ? asset : "credit",
        spent: inbound ? toDecimal(inbound.burned) : change.amount,
        delivered: change.amount,
      });
    }
  }

  // Circle's fee comes out on the way. What it did not need reaches the merchant as well.
  const wanted = parseAmount(request.amount);
  if (inbound ? received < wanted : received !== wanted) {
    return {
      status: "mismatch",
      reason: `The merchant received ${toDecimal(received)} instead of ${request.amount}.`,
    };
  }
  // Money already on its way from another chain cannot be called back, so late is still paid.
  if (!inbound && Date.parse(transaction.created_at) / 1000 > request.expiresAt + 30) {
    return { status: "mismatch", reason: "The payment arrived after the request expired." };
  }
  return {
    status: "paid",
    receipt: {
      requestId: id,
      hash: transaction.hash,
      ledger: transaction.ledger,
      paidAt: transaction.created_at,
      payer: inbound ? inboundPayer(inbound) : transaction.source_account,
      feePaidBy: transaction.fee_account,
      feeCharged: toDecimal(BigInt(transaction.fee_charged)),
      method: inbound ? "bridge" : contract ? "credit" : "balances",
      received: toDecimal(received),
      legs,
      locked,
    },
  };
}

function invokes(operation: HorizonOperation, contractId: string): boolean {
  const first = operation.parameters?.[0];
  if (first?.type !== "Address") return false;
  return Address.fromScVal(xdr.ScVal.fromXDR(first.value, "base64")).toString() === contractId;
}

/** The Circle message a transaction delivered, if it pays this request. */
function readDelivery(
  network: Pick<NetworkConfig, "bridge">,
  request: PaymentRequest,
  operation: HorizonOperation,
): InboundTransfer | null {
  if (!invokes(operation, network.bridge.forwarder)) return null;
  const message = operation.parameters?.[2];
  if (message?.type !== "Bytes") return null;
  const bytes = scValToNative(xdr.ScVal.fromXDR(message.value, "base64")) as Uint8Array;
  return readInbound(network, request, bytesToHex(bytes));
}

/** Checks one known transaction. Use this when the checkout has told you its hash. */
export async function verifyTransaction(
  network: Pick<NetworkConfig, "horizonUrl" | "settlementContract" | "bridge">,
  request: PaymentRequest,
  hash: string,
): Promise<Verification> {
  if (!/^[0-9a-f]{64}$/.test(hash)) return { status: "not_found" };
  try {
    const [transaction, operations] = await Promise.all([
      getJson<HorizonTransaction>(`${network.horizonUrl}/transactions/${hash}`),
      getJson<Page<HorizonOperation>>(
        `${network.horizonUrl}/transactions/${hash}/operations?limit=100`,
      ),
    ]);
    return reconcile(request, transaction, operations._embedded.records, network);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return { status: "not_found" };
    throw error;
  }
}

/**
 * Finds the payment of a request without knowing its hash.
 *
 * A payment from balances is found through the account it had to create, a loan through the
 * settlement contract's record. The merchant's own history is read as well, to notice money sent
 * for the same request some other way. The earliest payment is *the* payment and the rest are
 * duplicates: ledger order is the same for everyone, so any number of servers asking at the same
 * time get the same answer.
 */
export async function findPayment(
  network: ReceiptNetwork,
  request: PaymentRequest,
): Promise<Verification> {
  const once = await findOncePayment(network, request);
  const known = once ? await verifyTransaction(network, request, once) : null;
  const first = known?.status === "paid" ? known.receipt : null;

  const since = first ? Date.parse(first.paidAt) / 1000 : request.expiresAt - MAX_LIFETIME;
  const scan = await scanMerchant(network, request, since);
  const hashes = new Set([...(first ? [first.hash] : []), ...scan.hashes]);
  if (hashes.size === 0 && !scan.complete) {
    const loan = await findLoan(network, request);
    if (loan) hashes.add(loan);
  }

  const candidates = await Promise.all(
    [...hashes].map((hash) =>
      hash === first?.hash ? known! : verifyTransaction(network, request, hash),
    ),
  );
  const [receipt, ...duplicates] = candidates.flatMap((candidate) =>
    candidate.status === "paid" ? [candidate.receipt] : [],
  );
  if (!receipt) return { status: "not_found" };
  return { status: "paid", receipt, ...(duplicates.length ? { duplicates } : {}) };
}

/** Transactions into the merchant's account that carry the request's id, oldest first. */
async function scanMerchant(
  network: ReceiptNetwork,
  request: PaymentRequest,
  since: number,
): Promise<{ hashes: string[]; complete: boolean }> {
  const id = requestId(request);
  const hashes = new Set<string>();
  let url: string | undefined =
    `${network.horizonUrl}/accounts/${request.to}/payments?order=desc&limit=${PAGE_SIZE}&join=transactions`;
  for (let page = 0; url && page < MAX_PAGES; page++) {
    let result: Page<HorizonOperation>;
    try {
      result = await getJson<Page<HorizonOperation>>(url);
    } catch (error) {
      if (error instanceof HttpError && error.status === 404) return { hashes: [], complete: true };
      throw error;
    }
    const { records } = result._embedded;
    for (const operation of records) {
      const { transaction } = operation;
      if (!transaction) continue;
      if (memoHex(transaction) === id || carriesId(operation, id)) hashes.add(transaction.hash);
    }
    const oldest = records.at(-1)?.transaction?.created_at;
    const reached = oldest !== undefined && Date.parse(oldest) / 1000 < since;
    if (records.length < PAGE_SIZE || reached) {
      return { hashes: [...hashes].reverse(), complete: true };
    }
    url = result._links.next?.href;
  }
  return { hashes: [...hashes].reverse(), complete: false };
}

async function findLoan(network: ReceiptNetwork, request: PaymentRequest): Promise<string | null> {
  const payer = await readContractPayer(network, "receipt", paymentArgument(network, request));
  if (!payer) return null;
  const operation = await findPayerOperation<HorizonOperation>(
    network,
    payer,
    (item) => item.transaction_successful && carriesId(item, requestId(request)),
  );
  return operation?.transaction_hash ?? null;
}

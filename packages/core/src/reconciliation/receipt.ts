import { Address, xdr } from "@stellar/stellar-sdk";
import { parseAmount, toDecimal, type Stroops } from "../amounts";
import { getJson, HttpError } from "../http";
import type { NetworkConfig } from "../network";
import { requestId, type PaymentRequest } from "../requests/request";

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
  payer: string;
  /** Who paid the network fee. Different from the payer when the payment was sponsored. */
  feePaidBy: string;
  feeCharged: string;
  method: "balances" | "credit";
  received: string;
  legs: ReceiptLeg[];
  /** Collateral locked in the lending pool as part of a credit payment. */
  locked: { asset: string; amount: string }[];
}

export type Verification =
  | { status: "paid"; receipt: PaymentReceipt }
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

const PAGE_SIZE = 100;
const MAX_PAGES = 10;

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
  settlementContract?: string | null,
): Verification {
  const id = requestId(request);
  if (!transaction.successful) return { status: "mismatch", reason: "The transaction failed." };

  const credit = operations.length === 1 && operations[0]!.type === "invoke_host_function";
  if (credit) {
    if (!settlementContract || !invokes(operations[0]!, settlementContract)) {
      return { status: "mismatch", reason: "The payment used an unknown contract." };
    }
    if (!carriesId(operations[0]!, id)) {
      return { status: "mismatch", reason: "The payment belongs to a different request." };
    }
  } else if (memoHex(transaction) !== id) {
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
        asset: change.from === transaction.source_account ? asset : "credit",
        spent: change.amount,
        delivered: change.amount,
      });
    }
  }

  if (received !== parseAmount(request.amount)) {
    return {
      status: "mismatch",
      reason: `The merchant received ${toDecimal(received)} instead of ${request.amount}.`,
    };
  }
  if (Date.parse(transaction.created_at) / 1000 > request.expiresAt + 30) {
    return { status: "mismatch", reason: "The payment arrived after the request expired." };
  }
  return {
    status: "paid",
    receipt: {
      requestId: id,
      hash: transaction.hash,
      ledger: transaction.ledger,
      paidAt: transaction.created_at,
      payer: transaction.source_account,
      feePaidBy: transaction.fee_account,
      feeCharged: toDecimal(BigInt(transaction.fee_charged)),
      method: credit ? "credit" : "balances",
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

/** Checks one known transaction. Use this when the checkout has told you its hash. */
export async function verifyTransaction(
  network: Pick<NetworkConfig, "horizonUrl" | "settlementContract">,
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
    return reconcile(
      request,
      transaction,
      operations._embedded.records,
      network.settlementContract,
    );
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return { status: "not_found" };
    throw error;
  }
}

/** Finds a payment for a request without knowing its hash, by reading the merchant's account. */
export async function findPayment(
  network: Pick<NetworkConfig, "horizonUrl" | "settlementContract">,
  request: PaymentRequest,
  since?: number,
): Promise<Verification> {
  const id = requestId(request);
  let url: string | undefined =
    `${network.horizonUrl}/accounts/${request.to}/payments?order=desc&limit=${PAGE_SIZE}&join=transactions`;
  for (let page = 0; url && page < MAX_PAGES; page++) {
    let result: Page<HorizonOperation>;
    try {
      result = await getJson<Page<HorizonOperation>>(url);
    } catch (error) {
      if (error instanceof HttpError && error.status === 404) return { status: "not_found" };
      throw error;
    }
    const records = result._embedded.records;
    for (const operation of records) {
      const transaction = operation.transaction;
      if (!transaction) continue;
      if (memoHex(transaction) === id || carriesId(operation, id)) {
        const verified = await verifyTransaction(network, request, transaction.hash);
        if (verified.status === "paid") return verified;
      }
    }
    const oldest = records.at(-1)?.transaction?.created_at;
    if (records.length < PAGE_SIZE) break;
    if (since && oldest && Date.parse(oldest) / 1000 < since) break;
    url = result._links.next?.href;
  }
  return { status: "not_found" };
}

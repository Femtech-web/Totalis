import { bytesToHex } from "@noble/hashes/utils";
import type { FeeBumpTransaction, Transaction } from "@stellar/stellar-sdk";
import { TotalisError, type TotalisErrorCode } from "../errors";
import { getJson, HttpError } from "../http";
import type { NetworkConfig } from "../network";

interface HorizonProblem {
  status?: number;
  extras?: {
    result_codes?: { transaction?: string; inner_transaction?: string; operations?: string[] };
  };
}

export interface Submitted {
  hash: string;
  ledger: number;
}

const FAILURES: Record<string, [TotalisErrorCode, string]> = {
  tx_too_late: ["quote_expired", "The quote expired before it reached the network."],
  tx_bad_seq: [
    "rejected_transaction",
    "Another transaction from this account went first. Refresh the quote and try again.",
  ],
  tx_insufficient_balance: ["insufficient_value", "There is not enough XLM for the network fee."],
  tx_bad_auth: ["rejected_transaction", "The wallet's signature was not accepted."],
  op_over_source_max: ["price_moved", "The price moved past the limit you approved."],
  op_too_few_offers: ["price_moved", "There is no longer enough liquidity for this payment."],
  op_underfunded: ["insufficient_value", "A balance changed and no longer covers the payment."],
  op_cross_self: ["own_offer", "This payment would trade against your own open offer."],
  op_no_trust: ["merchant_cannot_receive", "The merchant can no longer receive this asset."],
  op_line_full: ["merchant_cannot_receive", "The merchant's account cannot accept this amount."],
  function_trapped: [
    "credit_unavailable",
    "The lending pool or the settlement contract refused this payment.",
  ],
  resource_limit_exceeded: ["credit_unavailable", "The lending pool changed during the payment."],
  // The first payment of a request retires the once-only key, so a second one is signed in vain.
  tx_bad_auth_extra: ["already_paid", "Another payment for this request reached the ledger first."],
  op_already_exists: ["already_paid", "Another payment for this request reached the ledger first."],
  op_does_not_exist: ["price_moved", "The unclaimed funds in this quote are no longer available."],
};

/** The first failure that explains the outcome. A failed transaction moves no assets. */
export function explainFailure(problem: HorizonProblem): TotalisError {
  const codes = problem.extras?.result_codes;
  const candidates = [
    ...(codes?.operations ?? []),
    codes?.inner_transaction ?? "",
    codes?.transaction ?? "",
  ];
  for (const code of candidates) {
    const known = FAILURES[code];
    if (known) return new TotalisError(known[0], `${known[1]} Nothing was exchanged or paid.`);
  }
  return new TotalisError(
    "rejected_transaction",
    `The network did not accept this payment${codes ? ` (${candidates.filter(Boolean).join(", ")})` : ""}. Nothing was exchanged or paid.`,
  );
}

/**
 * Submits and waits until the ledger decides. A timeout is not a failure: the transaction may
 * still land, so its hash is polled until its own time limit has passed.
 */
export async function submitClassic(
  network: NetworkConfig,
  transaction: Transaction | FeeBumpTransaction,
  deadline: number,
): Promise<Submitted> {
  const hash = bytesToHex(transaction.hash());
  let response: Response | null = null;
  try {
    response = await fetch(`${network.horizonUrl}/transactions`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ tx: transaction.toXDR() }),
      signal: AbortSignal.timeout(35_000),
    });
  } catch {
    return waitForTransaction(network, hash, deadline);
  }
  if (response.ok) {
    const body = (await response.json()) as { hash: string; ledger: number };
    return { hash: body.hash, ledger: body.ledger };
  }
  if (response.status === 400) throw explainFailure((await response.json()) as HorizonProblem);
  return waitForTransaction(network, hash, deadline);
}

export async function waitForTransaction(
  network: NetworkConfig,
  hash: string,
  deadline: number,
): Promise<Submitted> {
  const LEDGER_MARGIN = 15;
  while (Date.now() / 1000 < deadline + LEDGER_MARGIN) {
    try {
      const found = await getJson<{ ledger: number; successful: boolean }>(
        `${network.horizonUrl}/transactions/${hash}`,
      );
      if (!found.successful) {
        throw new TotalisError(
          "rejected_transaction",
          "The payment failed on the ledger. Nothing was exchanged or paid.",
        );
      }
      return { hash, ledger: found.ledger };
    } catch (error) {
      if (!(error instanceof HttpError && error.status === 404)) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new TotalisError(
    "quote_expired",
    "The network did not include this payment before it expired. Nothing was exchanged or paid.",
  );
}

import {
  Memo,
  Operation,
  TransactionBuilder,
  Account,
  type Transaction,
} from "@stellar/stellar-sdk";
import { toDecimal } from "../amounts";
import { toSdkAsset } from "../assets/asset";
import { TotalisError } from "../errors";
import type { NetworkConfig } from "../network";
import type { PaymentPlan } from "../planning/plan";
import { requestId, type PaymentRequest } from "../requests/request";
import { onceKey, onceOperations } from "./once";

/** Time a customer has to review and sign before the quote dies on the ledger itself. */
export const QUOTE_SECONDS = 180;
/** The most offered per operation. The network charges its going rate, normally 0.00001 XLM. */
export const MAX_FEE_PER_OPERATION = 10_000n;

export interface Payer {
  address: string;
  sequence: string;
}

export function quoteDeadline(request: PaymentRequest, now = Date.now()): number {
  return Math.min(Math.floor(now / 1000) + QUOTE_SECONDS, request.expiresAt);
}

export interface PaymentOptions {
  deadline?: number;
  /** With a sponsor, the ledger itself refuses a second payment of the same request. */
  sponsor?: string;
}

/**
 * One classic transaction: mark the request as settled, claim what is needed, then one payment
 * per asset, straight to the merchant. Stellar applies all of its operations or none. Every leg
 * names the exact amount the merchant receives and caps what the customer can be charged.
 */
export function buildPayment(
  network: NetworkConfig,
  request: PaymentRequest,
  plan: PaymentPlan,
  payer: Payer,
  { deadline = quoteDeadline(request), sponsor }: PaymentOptions = {},
): Transaction {
  const delivered = plan.legs.reduce((sum, leg) => sum + leg.delivers, 0n);
  if (plan.settlement !== request.asset || toDecimal(delivered) !== request.amount) {
    throw new TotalisError("rejected_transaction", "The plan does not match the request.");
  }
  if (payer.address === request.to) {
    throw new TotalisError("rejected_transaction", "This account is the merchant's own account.");
  }

  const settlement = toSdkAsset(plan.settlement);
  const builder = new TransactionBuilder(new Account(payer.address, payer.sequence), {
    fee: MAX_FEE_PER_OPERATION.toString(),
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime: deadline },
    memo: Memo.hash(requestId(request)),
  });

  if (sponsor) {
    for (const operation of onceOperations(request, sponsor)) builder.addOperation(operation);
  }
  const trustlines = new Set<string>();
  for (const claim of plan.claims) {
    if (claim.needsTrustline && !trustlines.has(claim.asset)) {
      trustlines.add(claim.asset);
      builder.addOperation(Operation.changeTrust({ asset: toSdkAsset(claim.asset) }));
    }
    builder.addOperation(Operation.claimClaimableBalance({ balanceId: claim.id }));
  }

  for (const leg of plan.legs) {
    builder.addOperation(
      leg.path.length === 1
        ? Operation.payment({
            destination: request.to,
            asset: settlement,
            amount: toDecimal(leg.delivers),
          })
        : Operation.pathPaymentStrictReceive({
            sendAsset: toSdkAsset(leg.asset),
            sendMax: toDecimal(leg.limit),
            destination: request.to,
            destAsset: settlement,
            destAmount: toDecimal(leg.delivers),
            path: leg.path.slice(1, -1).map(toSdkAsset),
          }),
    );
  }
  const transaction = builder.build();
  if (sponsor) transaction.sign(onceKey(request));
  return transaction;
}

/** What a payment can cost in network fees, so the planner never spends the XLM needed for them. */
export function feeAllowance(assetCount: number, claimCount: number): bigint {
  return MAX_FEE_PER_OPERATION * BigInt(Math.max(1, assetCount + claimCount * 2));
}

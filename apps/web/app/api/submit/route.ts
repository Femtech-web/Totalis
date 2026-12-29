import { TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import {
  decodeRequest,
  findPayment,
  inspectConversion,
  inspectPayment,
  isExpired,
  isRemote,
  sponsorFee,
  submitClassic,
  TotalisError,
  trackRemotePayment,
  verifyTransaction,
  type NetworkConfig,
  type PaymentRequest,
  type Verification,
} from "@totalis/core";
import { reserveBudget } from "@/server/budget";
import { assertPilot, serviceFor } from "@/server/config";
import { errorResponse, rateLimiter, readJson } from "@/server/http";

export const maxDuration = 60;

const limit = rateLimiter(20, 60_000);
const SPONSOR_BASE_FEE = 10_000n;

/**
 * Checks that a signed transaction is exactly this payment and nothing else, pays its network
 * fee, submits it, then reads the result back from the ledger before calling it paid.
 *
 * With `step: "convert"` it accepts only the preparation of a payment to another chain.
 */
export async function POST(incoming: Request): Promise<Response> {
  let release: (() => void) | undefined;
  try {
    limit(incoming);
    const body = await readJson(incoming);
    if (typeof body.request !== "string" || typeof body.transaction !== "string") {
      throw new TotalisError("invalid_request", "A request and a transaction are required.");
    }
    const request = decodeRequest(body.request);
    const service = serviceFor(request.network);
    const { network, sponsor } = service;
    if (isExpired(request)) {
      throw new TotalisError("request_expired", "This payment request has expired.");
    }
    const converting = body.step === "convert";
    const inspect = converting ? inspectConversion : inspectPayment;
    const payment = inspect(network, request, body.transaction, { sponsor: sponsor.publicKey() });
    assertPilot(service, request, payment.source);

    const fee = worstFee(payment);
    [release] = await Promise.all([
      reserveBudget(service, payment.source, fee),
      assertOpen(network, request),
    ]);

    // Our own operations in it are the once-only account, which `inspectPayment` has matched.
    if (payment.operations.some(({ source }) => source === sponsor.publicKey())) {
      payment.sign(sponsor);
    }
    const sponsored = TransactionBuilder.buildFeeBumpTransaction(
      sponsor,
      SPONSOR_BASE_FEE.toString(),
      payment,
      network.passphrase,
    );
    sponsored.sign(sponsor);
    const { hash } = await submitClassic(network, sponsored, Number(payment.timeBounds!.maxTime));

    if (converting) return Response.json({ hash, status: "converted" });
    if (isRemote(request.to)) return Response.json({ hash, status: "departed" });
    const result = await confirm(network, request, hash);
    if (result.status !== "paid") {
      return Response.json({ hash, status: result.status }, { status: 202 });
    }
    return Response.json({ hash, status: "paid", receipt: result.receipt });
  } catch (error) {
    return errorResponse(error);
  } finally {
    release?.();
  }
}

/** The most the ledger could charge us. Resource fees of contract calls are part of `fee`. */
function worstFee(payment: Transaction): bigint {
  const contract = payment.operations[0]?.type === "invokeHostFunction";
  const inclusion = SPONSOR_BASE_FEE * BigInt(payment.operations.length + 1);
  return contract ? sponsorFee(payment) + inclusion : (sponsorFee(payment), inclusion);
}

async function assertOpen(network: NetworkConfig, request: PaymentRequest): Promise<void> {
  const paid = isRemote(request.to)
    ? (await trackRemotePayment(network, request)) !== null
    : (await findPayment(network, request)).status === "paid";
  if (paid) throw new TotalisError("already_paid", "This request has already been paid.");
}

/** The ledger has closed by now, but Horizon can take a moment to serve its operations. */
async function confirm(
  network: NetworkConfig,
  request: PaymentRequest,
  hash: string,
): Promise<Verification> {
  let result: Verification = { status: "not_found" };
  for (let attempt = 0; attempt < 6; attempt++) {
    result = await verifyTransaction(network, request, hash);
    if (result.status !== "not_found") break;
    await new Promise((resolve) => setTimeout(resolve, 700));
  }
  return result;
}

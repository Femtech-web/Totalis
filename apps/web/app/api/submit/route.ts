import { TransactionBuilder } from "@stellar/stellar-sdk";
import {
  decodeRequest,
  findPayment,
  inspectPayment,
  isExpired,
  sponsorFee,
  submitClassic,
  TotalisError,
  verifyTransaction,
  type Verification,
} from "@totalis/core";
import { sponsorKey, testnet } from "@/server/config";
import { errorResponse, rateLimiter, readJson } from "@/server/http";

export const maxDuration = 60;

const limit = rateLimiter(20, 60_000);
const SPONSOR_BASE_FEE = "10000";

/**
 * Checks that a signed transaction is exactly this payment and nothing else, pays its network
 * fee, submits it, then reads the result back from the ledger before calling it paid.
 */
export async function POST(incoming: Request): Promise<Response> {
  try {
    limit(incoming);
    const body = await readJson(incoming);
    if (typeof body.request !== "string" || typeof body.transaction !== "string") {
      throw new TotalisError("invalid_request", "A request and a transaction are required.");
    }
    const request = decodeRequest(body.request);
    if (request.network !== "testnet") {
      throw new TotalisError("sponsorship_denied", "Payments are only enabled on testnet.");
    }
    if (isExpired(request)) {
      throw new TotalisError("request_expired", "This payment request has expired.");
    }
    const payment = inspectPayment(testnet, request, body.transaction);
    if ((await findPayment(testnet, request)).status === "paid") {
      throw new TotalisError("already_paid", "This request has already been paid.");
    }

    sponsorFee(payment);
    const sponsor = sponsorKey();
    const sponsored = TransactionBuilder.buildFeeBumpTransaction(
      sponsor,
      SPONSOR_BASE_FEE,
      payment,
      testnet.passphrase,
    );
    sponsored.sign(sponsor);
    const { hash } = await submitClassic(testnet, sponsored, Number(payment.timeBounds!.maxTime));

    const result = await confirm(request, hash);
    if (result.status !== "paid") {
      return Response.json({ hash, status: result.status }, { status: 202 });
    }
    return Response.json({ hash, status: "paid", receipt: result.receipt });
  } catch (error) {
    return errorResponse(error);
  }
}

/** The ledger has closed by now, but Horizon can take a moment to serve its operations. */
async function confirm(
  request: Parameters<typeof verifyTransaction>[1],
  hash: string,
): Promise<Verification> {
  let result: Verification = { status: "not_found" };
  for (let attempt = 0; attempt < 6; attempt++) {
    result = await verifyTransaction(testnet, request, hash);
    if (result.status !== "not_found") break;
    await new Promise((resolve) => setTimeout(resolve, 700));
  }
  return result;
}

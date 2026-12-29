import {
  buildInboundDelivery,
  decodeRequest,
  inboundChain,
  inboundIncluded,
  loadAccount,
  submitClassic,
  TotalisError,
  trackInbound,
  type InboundProgress,
  type PaymentRequest,
} from "@totalis/core";
import { reserveDelivery } from "@/server/budget";
import { deliveryService, type Service } from "@/server/config";
import { errorResponse, rateLimiter, readJson } from "@/server/http";

export const maxDuration = 60;

const limit = rateLimiter(30, 60_000);
const PATIENCE_MS = 40_000;
const delivering = new Set<string>();

/**
 * Finishes a payment that was sent from another chain: waits for Circle to sign it, then submits
 * the Stellar transaction that pays the merchant. Safe to call any number of times, because
 * Circle's contract accepts each message once and only ever pays the account written in it.
 */
export async function POST(incoming: Request): Promise<Response> {
  try {
    limit(incoming);
    const body = await readJson(incoming);
    if (typeof body.request !== "string" || typeof body.hash !== "string") {
      throw new TotalisError("invalid_request", "A request and a transaction hash are required.");
    }
    const request = decodeRequest(body.request);
    const service = deliveryService(request.network);
    const chain = inboundChain(service.network, request);
    if (!chain) {
      throw new TotalisError("invalid_request", "This request is not payable from another chain.");
    }

    const until = Date.now() + PATIENCE_MS;
    let progress: InboundProgress;
    for (;;) {
      const found = await trackInbound(service.network, request, chain, body.hash);
      if (!found) throw new TotalisError("invalid_request", "That is not this payment.");
      progress = found;
      if (progress.stage === "settled" || Date.now() > until) break;
      if (progress.stage === "departed") await inboundIncluded(chain, progress.hash);
      else await deliver(service, request, progress);
      await new Promise((resolve) => setTimeout(resolve, 1_500));
    }
    const { stage, receipt } = progress;
    return Response.json({ stage, ...(receipt ? { receipt } : {}) });
  } catch (error) {
    return errorResponse(error);
  }
}

async function deliver(
  service: Omit<Service, "pilot">,
  request: PaymentRequest,
  { hash, message }: InboundProgress,
): Promise<void> {
  if (!message || delivering.has(hash)) return;
  delivering.add(hash);
  const { network, sponsor } = service;
  let release: (() => void) | undefined;
  try {
    const account = await loadAccount(network, sponsor.publicKey());
    if (!account) throw new TotalisError("network_unavailable", "The sponsor is not set up.");
    const transaction = await buildInboundDelivery(network, message, {
      address: sponsor.publicKey(),
      sequence: account.sequence,
    });
    release = await reserveDelivery(service, request.to, BigInt(transaction.fee));
    transaction.sign(sponsor);
    await submitClassic(network, transaction, Number(transaction.timeBounds!.maxTime));
  } catch (error) {
    // Someone else may have delivered it, or our sequence number was taken. The caller looks again.
    if (error instanceof TotalisError && error.code === "sponsorship_denied") throw error;
    console.error("delivery", hash, error);
  } finally {
    release?.();
    delivering.delete(hash);
  }
}

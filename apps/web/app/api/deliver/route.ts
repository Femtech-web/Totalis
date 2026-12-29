import {
  decodeRequest,
  inboundChain,
  inboundIncluded,
  TotalisError,
  trackInbound,
  type InboundProgress,
} from "@totalis/core";
import { deliveryService } from "@/server/config";
import { deliver, sweep } from "@/server/delivery";
import { errorResponse, rateLimiter, readJson } from "@/server/http";

export const maxDuration = 60;

const limit = rateLimiter(30, 60_000);
const PATIENCE_MS = 40_000;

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
      else if (progress.message) {
        await deliver(service, { hash: progress.hash, account: request.to }, progress.message);
      }
      await new Promise((resolve) => setTimeout(resolve, 1_500));
    }
    const { stage, receipt } = progress;
    return Response.json({ stage, ...(receipt ? { receipt } : {}) });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * Finishes every payment that is still on its way, on both networks. Vercel calls it twice a day
 * (vercel.json), and visits to the checkout do the same in between.
 */
export async function GET(incoming: Request): Promise<Response> {
  try {
    limit(incoming);
    const [testnet, mainnet] = await Promise.all(
      (["testnet", "mainnet"] as const).map((name) =>
        sweep(name).catch((error: unknown) => {
          if (!(error instanceof TotalisError)) console.error("sweep", name, error);
          return 0;
        }),
      ),
    );
    return Response.json({ finished: { testnet, mainnet } });
  } catch (error) {
    return errorResponse(error);
  }
}

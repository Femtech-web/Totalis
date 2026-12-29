import {
  decodeRequest,
  findPayment,
  inboundChain,
  isExpired,
  isRemote,
  NETWORKS,
  requestId,
  trackRemotePayment,
  verifyTransaction,
  type PaymentRequest,
} from "@totalis/core";
import { sweepLater } from "@/server/delivery";
import { errorResponse } from "@/server/http";

const HEADERS = { "access-control-allow-origin": "*", "cache-control": "no-store" };

/** GET /api/status?request=<token>[&tx=<hash>]: the ledger's answer, usable from any backend. */
export async function GET(incoming: Request): Promise<Response> {
  try {
    const query = new URL(incoming.url).searchParams;
    const request = decodeRequest(query.get("request") ?? "");
    const { network, to, asset, amount, reference, expiresAt } = request;
    const answer = await (isRemote(to) ? remoteStatus : localStatus)(request, query.get("tx"));
    if (!answer && inboundChain(NETWORKS[network], request)) sweepLater(network);
    return Response.json(
      {
        id: requestId(request),
        ...(answer ?? { status: isExpired(request) ? "expired" : "open" }),
        // Repeated so that a caller can compare them with its own order.
        request: { network, to, asset, amount, reference, expiresAt },
      },
      { headers: HEADERS },
    );
  } catch (error) {
    return errorResponse(error, HEADERS);
  }
}

async function localStatus(request: PaymentRequest, hash: string | null) {
  const network = NETWORKS[request.network];
  const direct = hash ? await verifyTransaction(network, request, hash) : null;
  const result = direct?.status === "paid" ? direct : await findPayment(network, request);
  if (result.status !== "paid") return null;
  return { status: "paid", receipt: result.receipt, duplicates: result.duplicates ?? [] };
}

/** Paid only once the merchant's own chain shows the money. */
async function remoteStatus(request: PaymentRequest, hash: string | null) {
  const delivery = await trackRemotePayment(NETWORKS[request.network], request, hash ?? undefined);
  return delivery && { status: delivery.destination ? "paid" : "in_transit", delivery };
}

import {
  decodeRequest,
  findPayment,
  isExpired,
  NETWORKS,
  requestId,
  verifyTransaction,
} from "@totalis/core";
import { errorResponse } from "@/server/http";

const HEADERS = { "access-control-allow-origin": "*", "cache-control": "no-store" };

/** GET /api/status?request=<token>[&tx=<hash>]: the ledger's answer, usable from any backend. */
export async function GET(incoming: Request): Promise<Response> {
  try {
    const query = new URL(incoming.url).searchParams;
    const request = decodeRequest(query.get("request") ?? "");
    const hash = query.get("tx");
    const network = NETWORKS[request.network];
    const result = hash
      ? await verifyTransaction(network, request, hash)
      : await findPayment(network, request);
    if (result.status === "paid") {
      return Response.json(
        { id: requestId(request), status: "paid", receipt: result.receipt },
        { headers: HEADERS },
      );
    }
    return Response.json(
      { id: requestId(request), status: isExpired(request) ? "expired" : "open" },
      { headers: HEADERS },
    );
  } catch (error) {
    return errorResponse(error, HEADERS);
  }
}

import { TotalisError } from "@totalis/core";
import { errorResponse } from "@/server/http";
import { describeService } from "@/server/service";

/** GET /api/service?network=testnet: whether payments are open, and under what limits. */
export async function GET(incoming: Request): Promise<Response> {
  try {
    const name = new URL(incoming.url).searchParams.get("network") ?? "testnet";
    if (name !== "testnet" && name !== "mainnet") {
      throw new TotalisError("invalid_request", "Unknown network.");
    }
    return Response.json(await describeService(name), {
      headers: { "cache-control": "public, max-age=5, s-maxage=5" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

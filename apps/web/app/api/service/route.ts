import { TotalisError } from "@totalis/core";
import { sweepLater } from "@/server/delivery";
import { errorResponse } from "@/server/http";
import { describeService } from "@/server/service";

/**
 * GET /api/service?network=testnet[&account=G…][&account=0x…]: whether payments are open, under
 * what limits, and whether those accounts may take part.
 */
export async function GET(incoming: Request): Promise<Response> {
  try {
    const query = new URL(incoming.url).searchParams;
    const name = query.get("network") ?? "testnet";
    if (name !== "testnet" && name !== "mainnet") {
      throw new TotalisError("invalid_request", "Unknown network.");
    }
    sweepLater(name);
    return Response.json(await describeService(name, query.getAll("account").slice(0, 4)), {
      headers: { "cache-control": "public, max-age=5, s-maxage=5" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

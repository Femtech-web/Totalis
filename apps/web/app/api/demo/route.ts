import { StrKey } from "@stellar/stellar-sdk";
import { TotalisError } from "@totalis/core";
import { faucetKey, testnet } from "@/server/config";
import { buildDemoGrant, isDemoProfile } from "@/server/demo-wallet";
import { errorResponse, rateLimiter, readJson } from "@/server/http";

const limit = rateLimiter(12, 60_000);

/** Stocks a practice wallet. The browser keeps the key, signs the result and submits it. */
export async function POST(request: Request): Promise<Response> {
  try {
    limit(request);
    const { address, profile } = await readJson(request);
    if (typeof address !== "string" || !StrKey.isValidEd25519PublicKey(address)) {
      throw new TotalisError("invalid_request", "The practice wallet address is not valid.");
    }
    if (!isDemoProfile(profile)) {
      throw new TotalisError("invalid_request", "Unknown practice wallet.");
    }
    const grant = await buildDemoGrant(testnet, faucetKey(), address, profile);
    return Response.json({ transaction: grant.toXDR() });
  } catch (error) {
    return errorResponse(error);
  }
}

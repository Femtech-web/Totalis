import { redirect } from "next/navigation";
import {
  BLEND_TESTNET_USDC,
  createRequest,
  encodeRequest,
  NETWORKS,
  remoteAccount,
} from "@totalis/core";
import deployment from "@totalis/core/testnet.json" with { type: "json" };
import { isDemoProfile } from "@/server/demo-wallet";

export const dynamic = "force-dynamic";

const { circleUsdc, bridge } = NETWORKS.testnet;

/**
 * Opens a fresh request with a stocked practice wallet. `to=base` pays the shop on Base.
 * `from=base` is for visitors with their own wallet there, so nothing is stocked.
 */
export function GET(incoming: Request): never {
  const query = new URL(incoming.url).searchParams;
  const wanted = query.get("wallet");
  const profile = isDemoProfile(wanted) ? wanted : "split";
  const across = query.get("to") === "base";
  const outside = query.get("from") === "base";
  const request = createRequest({
    network: "testnet",
    to: across ? remoteAccount(bridge.chains[0]!, deployment.baseMerchant) : deployment.merchant,
    asset: profile === "credit" && !across ? BLEND_TESTNET_USDC : circleUsdc,
    amount: outside ? "1" : across ? "8" : "10",
    title: "One A3 risograph print",
    reference: `HPR-${Math.floor(1_000 + Math.random() * 9_000)}`,
    merchantName: "Halden Print Room",
    expiresInSeconds: 60 * 60,
  });
  redirect(`/pay/${encodeRequest(request)}?${outside ? "from=base" : `practice=${profile}`}`);
}

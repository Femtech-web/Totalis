import { redirect } from "next/navigation";
import { createRequest, encodeRequest, NETWORKS } from "@totalis/core";
import deployment from "@totalis/core/testnet.json" with { type: "json" };
import { isDemoProfile } from "@/server/demo-wallet";

export const dynamic = "force-dynamic";

/** Opens a fresh 10 USDC request with a stocked practice wallet. */
export function GET(incoming: Request): never {
  const wanted = new URL(incoming.url).searchParams.get("wallet");
  const profile = isDemoProfile(wanted) ? wanted : "split";
  const request = createRequest({
    network: "testnet",
    to: deployment.merchant,
    asset: NETWORKS.testnet.assets[1]!.id,
    amount: "10",
    title: "One A3 risograph print",
    reference: `HPR-${Math.floor(1_000 + Math.random() * 9_000)}`,
    merchantName: "Halden Print Room",
    expiresInSeconds: 60 * 60,
  });
  redirect(`/pay/${encodeRequest(request)}?practice=${profile}`);
}

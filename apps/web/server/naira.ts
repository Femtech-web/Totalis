import "server-only";
import {
  candidatePaths,
  cheapestRoute,
  fairRate,
  loadAnchor,
  loadMarket,
  NETWORKS,
  ONE,
  PAYOUT_PROVIDERS,
} from "@totalis/core";
import type { NairaTerms } from "@/lib/payout";
import { cached } from "./cached";

const network = NETWORKS.mainnet;
const link = PAYOUT_PROVIDERS.find(({ id }) => id === "link")!;
/** Used only when LINK does not answer. */
const USUAL_MINIMUM = 10_000n * ONE;
const FRESH_SECONDS = 300;

/** Asks LINK and the mainnet market the real questions, and stops there. */
export const readNaira = (): Promise<NairaTerms> =>
  cached("naira", FRESH_SECONDS, async () => {
    const usdc = network.circleUsdc;
    const [anchor, market] = await Promise.all([
      loadAnchor(network, link).catch(() => null),
      loadMarket(network, [usdc], link.asset).catch(() => null),
    ]);
    const smallest = anchor?.minimum ?? USUAL_MINIMUM;
    const route =
      market && cheapestRoute(market, candidatePaths(usdc, link.asset, network.hubs), smallest);
    const best = market && fairRate(market, usdc, link.asset, network.hubs);
    return {
      open: anchor?.open ?? null,
      smallest: Number(smallest) / Number(ONE),
      cost: route ? Number(route.cost) / Number(ONE) : null,
      rate: route ? Number(smallest) / Number(route.cost) : null,
      loss: route && best ? 1 - Number(smallest) / (Number(route.cost) * best) : null,
    };
  });

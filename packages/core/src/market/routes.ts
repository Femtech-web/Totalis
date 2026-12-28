import { mulDivCeil, mulDivFloor, type Stroops } from "../amounts";
import type { AssetId } from "../assets/asset";
import type { MarketSnapshot } from "./snapshot";

export interface Route {
  path: AssetId[];
  /** Expected units of the first asset given up. */
  cost: Stroops;
  received: Stroops;
}

/** Direct, through one hub, and through two hubs. Longer paths rarely improve a small payment. */
export function candidatePaths(from: AssetId, to: AssetId, hubs: readonly AssetId[]): AssetId[][] {
  const middle = hubs.filter((hub) => hub !== from && hub !== to);
  const paths: AssetId[][] = [[from, to]];
  for (const first of middle) {
    paths.push([from, first, to]);
    for (const second of middle) if (second !== first) paths.push([from, first, second, to]);
  }
  return paths;
}

export function requiredPairs(
  from: readonly AssetId[],
  to: AssetId,
  hubs: readonly AssetId[],
): [AssetId, AssetId][] {
  const pairs = new Map<string, [AssetId, AssetId]>();
  for (const source of from) {
    if (source === to) continue;
    for (const path of candidatePaths(source, to, hubs)) {
      for (let i = 1; i < path.length; i++) {
        const pair = [path[i - 1]!, path[i]!].sort() as [AssetId, AssetId];
        pairs.set(pair.join("|"), pair);
      }
    }
  }
  return [...pairs.values()];
}

export function cheapestRoute(
  market: MarketSnapshot,
  paths: readonly AssetId[][],
  receive: Stroops,
): Route | null {
  let best: Route | null = null;
  for (const path of paths) {
    const cost = market.fork().receiveExactly(path, receive);
    if (cost !== null && (!best || cost < best.cost)) best = { path, cost, received: receive };
  }
  return best;
}

/** The most that `budget` can deliver while still leaving `slippageBps` of headroom under it. */
export function deepestRoute(
  market: MarketSnapshot,
  paths: readonly AssetId[][],
  budget: Stroops,
  slippageBps: bigint,
): Route | null {
  const spend = mulDivFloor(budget, 10_000n, 10_000n + slippageBps);
  let best: Route | null = null;
  for (const path of paths) {
    const received = market.fork().sendExactly(path, spend);
    if (received !== null && (!best || received > best.received)) {
      best = { path, cost: spend, received };
    }
  }
  return best;
}

export function withSlippage(cost: Stroops, slippageBps: bigint): Stroops {
  return mulDivCeil(cost, 10_000n + slippageBps, 10_000n);
}

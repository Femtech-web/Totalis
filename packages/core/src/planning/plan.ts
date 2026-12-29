import { minimum, type Stroops } from "../amounts";
import { NATIVE, type AssetId } from "../assets/asset";
import { BASE_RESERVE } from "../accounts/account";
import {
  candidatePaths,
  cheapestRoute,
  deepestRoute,
  withSlippage,
  type Route,
} from "../market/routes";
import type { MarketSnapshot } from "../market/snapshot";

export interface ClaimableFunds {
  id: string;
  asset: AssetId;
  amount: Stroops;
  needsTrustline: boolean;
}

export interface FundingSource {
  asset: AssetId;
  spendable: Stroops;
}

export interface Leg {
  asset: AssetId;
  path: AssetId[];
  /** What the quote expects the leg to cost. */
  expected: Stroops;
  /** The most the ledger may take. The customer signs this limit. */
  limit: Stroops;
  /** Exactly what the merchant receives from this leg. */
  delivers: Stroops;
}

export interface PaymentPlan {
  settlement: AssetId;
  amount: Stroops;
  legs: Leg[];
  claims: ClaimableFunds[];
  /** Value lost to spread and depth, in settlement units. An estimate used to compare plans. */
  conversionCost: number;
}

export interface Shortfall {
  settlement: AssetId;
  amount: Stroops;
  /** The most these sources could deliver together, after liquidity and slippage limits. */
  reachable: Stroops;
}

export type PlanResult = { ok: true; plan: PaymentPlan } | { ok: false; shortfall: Shortfall };

export interface PlanOptions {
  hubs: readonly AssetId[];
  slippageBps?: bigint;
  /** A source is only used down to this loss against its fair value. */
  maxLossBps?: number;
  claimables?: readonly ClaimableFunds[];
  /** Assets their owner would rather keep. Sold only for what the other balances cannot cover. */
  lastResort?: ReadonlySet<AssetId>;
}

export const DEFAULT_SLIPPAGE_BPS = 100n;
export const DEFAULT_MAX_LOSS_BPS = 300;
/** A second conversion must save at least this much of the payment to be worth adding. */
const EXTRA_ASSET_PENALTY_BPS = 25;
/** Selling something costs its owner more than the spread, so plans that sell less win ties. */
const CONVERSION_PENALTY_BPS = 5;
/**
 * Applies to what is sold of a last resort. It is above the most any balance may lose, so an
 * ordinary balance always goes first unless it would cover too little to be worth a conversion.
 */
const LAST_RESORT_PENALTY_BPS = 500;
/** Money already in the settlement asset is spent first, unless it covers less than this share. */
const DUST_SHARE_BPS = 100n;
const MAX_SOURCES = 8;
const PROBE: Stroops = 100_000n;

interface PricedSource extends FundingSource {
  paths: AssetId[][];
  /** Settlement units one unit is fairly worth: midway between selling it and buying it back. */
  fairRate: number;
}

interface Context {
  settlement: AssetId;
  slippageBps: bigint;
  maxLossBps: number;
}

export function fairRate(
  market: MarketSnapshot,
  asset: AssetId,
  settlement: AssetId,
  hubs: readonly AssetId[],
): number | null {
  if (asset === settlement) return 1;
  const sell = cheapestRoute(market, candidatePaths(asset, settlement, hubs), PROBE);
  if (!sell) return null;
  const sellRate = Number(PROBE) / Number(sell.cost);
  const back = cheapestRoute(market, candidatePaths(settlement, asset, hubs), sell.cost);
  if (!back) return sellRate;
  const buyRate = Number(back.cost) / Number(sell.cost);
  // Prices cross when a small stale pool overpays for the first cents. That is not what the asset
  // is worth: what it can be bought back for is.
  return buyRate > sellRate ? Math.sqrt(sellRate * buyRate) : buyRate;
}

function loss(source: PricedSource, route: Route): number {
  return Math.max(0, Number(route.cost) * source.fairRate - Number(route.received));
}

function withinLoss(source: PricedSource, route: Route, context: Context): boolean {
  return loss(source, route) * 10_000 <= Number(route.received) * context.maxLossBps;
}

/** The most `source` can contribute towards `needed`, or null if it cannot be converted fairly. */
function contribution(
  market: MarketSnapshot,
  source: PricedSource,
  needed: Stroops,
  context: Context,
): { route: Route; limit: Stroops } | null {
  if (source.asset === context.settlement) {
    const received = minimum(source.spendable, needed);
    if (received <= 0n) return null;
    return { route: { path: [source.asset], cost: received, received }, limit: received };
  }

  const quote = (receive: Stroops) => {
    const route = cheapestRoute(market, source.paths, receive);
    if (!route) return null;
    const limit = withSlippage(route.cost, context.slippageBps);
    return limit <= source.spendable && withinLoss(source, route, context)
      ? { route, limit }
      : null;
  };

  const full = quote(needed);
  if (full) return full;

  // No route when the balance is larger than the whole market, which can still take part of it.
  const deepest = deepestRoute(market, source.paths, source.spendable, context.slippageBps);
  let high = deepest ? minimum(deepest.received, needed) : needed;
  const drained = quote(high);
  if (drained) return drained;

  let low = 0n;
  let best: ReturnType<typeof quote> = null;
  while (high - low > PROBE) {
    const middle = (low + high) / 2n;
    const attempt = quote(middle);
    if (attempt) {
      best = attempt;
      low = middle;
    } else {
      high = middle;
    }
  }
  return best;
}

/** Fills `amount` from `sources` in order, pricing each leg against what earlier legs left. */
function fill(
  market: MarketSnapshot,
  sources: readonly PricedSource[],
  amount: Stroops,
  context: Context,
): { legs: Leg[]; delivered: Stroops; cost: number } {
  const depth = market.fork();
  const legs: Leg[] = [];
  let remaining = amount;
  let cost = 0;
  for (const source of sources) {
    if (remaining <= 0n) break;
    const part = contribution(depth, source, remaining, context);
    if (!part) continue;
    if (part.route.path.length > 1) depth.receiveExactly(part.route.path, part.route.received);
    legs.push({
      asset: source.asset,
      path: part.route.path,
      expected: part.route.cost,
      limit: part.limit,
      delivers: part.route.received,
    });
    remaining -= part.route.received;
    cost += loss(source, part.route);
  }
  return { legs, delivered: amount - remaining, cost };
}

function price(
  market: MarketSnapshot,
  sources: readonly FundingSource[],
  amount: Stroops,
  options: PlanOptions,
  context: Context,
): PricedSource[] {
  const turn = ({ source: { asset } }: { source: PricedSource }) =>
    asset === context.settlement ? 0 : options.lastResort?.has(asset) ? 2 : 1;
  return sources
    .flatMap((source) => {
      if (source.spendable <= 0n) return [];
      const rate = fairRate(market, source.asset, context.settlement, options.hubs);
      if (!rate) return [];
      const paths =
        source.asset === context.settlement
          ? []
          : candidatePaths(source.asset, context.settlement, options.hubs);
      return [{ ...source, paths, fairRate: rate }];
    })
    .map((source) => {
      const part = contribution(market, source, amount, context);
      const rate = part ? loss(source, part.route) / Number(part.route.received) : Infinity;
      return { source, rate, reach: part ? Number(part.route.received) : 0 };
    })
    .filter(({ reach }) => reach > 0)
    .sort((a, b) => b.reach - a.reach)
    .slice(0, MAX_SOURCES)
    .sort((a, b) => turn(a) - turn(b) || a.rate - b.rate)
    .map(({ source }) => source);
}

/** What a plan costs the customer beyond the spread, in settlement units. */
function inconvenience(
  legs: readonly Leg[],
  amount: Stroops,
  lastResort: ReadonlySet<AssetId> = new Set(),
): number {
  const converted = legs.filter(({ path }) => path.length > 1);
  const dust = legs.some(
    ({ path, delivers }) => path.length === 1 && delivers * 10_000n < amount * DUST_SHARE_BPS,
  );
  const extra = Math.max(0, converted.length - 1) + (dust ? 1 : 0);
  const total = (parts: readonly Leg[]) =>
    parts.reduce((sum, { delivers }) => sum + Number(delivers), 0);
  const kept = converted.filter(({ asset }) => lastResort.has(asset));
  return (
    (Number(amount) * EXTRA_ASSET_PENALTY_BPS * extra +
      total(converted) * CONVERSION_PENALTY_BPS +
      total(kept) * LAST_RESORT_PENALTY_BPS) /
    10_000
  );
}

function bestPlan(
  market: MarketSnapshot,
  sources: readonly FundingSource[],
  amount: Stroops,
  options: PlanOptions,
  context: Context,
): { legs: Leg[]; cost: number } | { reachable: Stroops } {
  const priced = price(market, sources, amount, options, context);
  let best: { legs: Leg[]; cost: number; score: number } | null = null;

  for (let mask = 1; mask < 1 << priced.length; mask++) {
    const subset = priced.filter((_, index) => mask & (1 << index));
    const result = fill(market, subset, amount, context);
    if (result.delivered !== amount || result.legs.length !== subset.length) continue;
    const score = result.cost + inconvenience(result.legs, amount, options.lastResort);
    if (!best || score < best.score) best = { legs: result.legs, cost: result.cost, score };
  }
  return best ?? { reachable: fill(market, priced, amount, context).delivered };
}

/**
 * Chooses which assets fund an exact payment.
 *
 * Money already in the settlement asset goes first, so nothing is sold that did not need to be, and
 * investments go last. One conversion is preferred over several at a comparable cost. Unclaimed
 * funds are only touched when the wallet's own balances cannot cover the payment.
 */
export function planPayment(
  market: MarketSnapshot,
  sources: readonly FundingSource[],
  settlement: AssetId,
  amount: Stroops,
  options: PlanOptions,
): PlanResult {
  const context: Context = {
    settlement,
    slippageBps: options.slippageBps ?? DEFAULT_SLIPPAGE_BPS,
    maxLossBps: options.maxLossBps ?? DEFAULT_MAX_LOSS_BPS,
  };
  const waiting = [...(options.claimables ?? [])].sort((a, b) => (a.amount < b.amount ? 1 : -1));
  const included: ClaimableFunds[] = [];

  for (;;) {
    const result = bestPlan(market, addClaims(sources, included), amount, options, context);
    if ("legs" in result) {
      return {
        ok: true,
        plan: {
          settlement,
          amount,
          legs: result.legs,
          claims: neededClaims(sources, included, result.legs),
          conversionCost: result.cost,
        },
      };
    }
    const next = waiting.shift();
    if (!next) {
      return { ok: false, shortfall: { settlement, amount, reachable: result.reachable } };
    }
    included.push(next);
  }
}

/** What every source could deliver together if the payment were as large as possible. */
export function purchasingPower(
  market: MarketSnapshot,
  sources: readonly FundingSource[],
  settlement: AssetId,
  options: PlanOptions,
): Stroops {
  const context: Context = {
    settlement,
    slippageBps: options.slippageBps ?? DEFAULT_SLIPPAGE_BPS,
    maxLossBps: options.maxLossBps ?? DEFAULT_MAX_LOSS_BPS,
  };
  const unlimited = 1n << 62n;
  const priced = price(market, sources, unlimited, options, context);
  return fill(market, priced, unlimited, context).delivered;
}

function addClaims(
  sources: readonly FundingSource[],
  claims: readonly ClaimableFunds[],
): FundingSource[] {
  const totals = new Map(sources.map(({ asset, spendable }) => [asset, spendable]));
  for (const claim of claims) {
    totals.set(claim.asset, (totals.get(claim.asset) ?? 0n) + claim.amount);
    if (claim.needsTrustline) totals.set(NATIVE, (totals.get(NATIVE) ?? 0n) - BASE_RESERVE);
  }
  if ((totals.get(NATIVE) ?? 0n) < 0n) return [...sources];
  return [...totals].map(([asset, spendable]) => ({ asset, spendable }));
}

function neededClaims(
  sources: readonly FundingSource[],
  included: readonly ClaimableFunds[],
  legs: readonly Leg[],
): ClaimableFunds[] {
  return included.filter((claim) => {
    const leg = legs.find(({ asset }) => asset === claim.asset);
    const held = sources.find(({ asset }) => asset === claim.asset)?.spendable ?? 0n;
    return leg !== undefined && leg.limit > held;
  });
}

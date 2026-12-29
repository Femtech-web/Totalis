import { Account, Operation, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { minimum, mulDivCeil, toDecimal, type Stroops } from "../amounts";
import { toSdkAsset, type AssetId } from "../assets/asset";
import { TotalisError } from "../errors";
import { MAX_FEE_PER_OPERATION, QUOTE_SECONDS, type Payer } from "../execution/build";
import { candidatePaths, cheapestRoute, withSlippage } from "../market/routes";
import type { MarketSnapshot } from "../market/snapshot";
import type { NetworkConfig } from "../network";
import { DEFAULT_MAX_LOSS_BPS, DEFAULT_SLIPPAGE_BPS, fairRate, type Leg } from "../planning/plan";

/** Buying an exact amount of the asset a payout provider redeems, for the account that sends it. */
export interface Purchase {
  from: AssetId;
  to: AssetId;
  /** Exactly what arrives. */
  received: Stroops;
  /** One per route. The purchase is spread out so that no single pool carries all of it. */
  legs: Leg[];
  expected: Stroops;
  /** The most the ledger may take. */
  limit: Stroops;
  /** Share lost against fair value, measured the way payments are. */
  loss: number;
}

const PIECES = 20n;

/**
 * Finds the cheapest mix of routes, a twentieth at a time, each priced after the ones before it.
 * Null when the market cannot sell this much at any price.
 */
export function planPurchase(
  market: MarketSnapshot,
  from: AssetId,
  to: AssetId,
  amount: Stroops,
  hubs: readonly AssetId[],
): Purchase | null {
  const fair = fairRate(market, from, to, hubs);
  if (!fair || amount <= 0n) return null;
  const paths = candidatePaths(from, to, hubs);
  const depth = market.fork();
  const shares = new Map<AssetId[], Stroops>();
  const piece = mulDivCeil(amount, 1n, PIECES);
  for (let left = amount; left > 0n; left -= minimum(piece, left)) {
    const route = cheapestRoute(depth, paths, minimum(piece, left));
    if (!route) return null;
    depth.receiveExactly(route.path, route.received);
    shares.set(route.path, (shares.get(route.path) ?? 0n) + route.received);
  }

  // The ledger runs each route once, in order, so that is how the final price is taken.
  const ledger = market.fork();
  const legs: Leg[] = [];
  for (const [path, delivers] of shares) {
    const expected = ledger.receiveExactly(path, delivers);
    if (expected === null) return null;
    const limit = withSlippage(expected, DEFAULT_SLIPPAGE_BPS);
    legs.push({ asset: from, path, expected, limit, delivers });
  }
  const total = (pick: (leg: Leg) => Stroops) => legs.reduce((sum, leg) => sum + pick(leg), 0n);
  const expected = total((leg) => leg.expected);
  const loss = Math.max(0, Number(expected) * fair - Number(amount)) / Number(amount);
  return { from, to, received: amount, legs, expected, limit: total((leg) => leg.limit), loss };
}

/** The same limit payments have. Nothing above it is ever built. */
export const isFairPurchase = ({ loss }: Purchase): boolean =>
  loss * 10_000 <= DEFAULT_MAX_LOSS_BPS;

/** One transaction, back to the owner's own account. Every route happens or none does. */
export function buildPurchase(
  network: NetworkConfig,
  purchase: Purchase,
  owner: Payer,
  { openTrustline = false, now = Date.now() } = {},
): Transaction {
  if (!isFairPurchase(purchase)) {
    throw new TotalisError("price_moved", "This market is too thin for a fair price right now.");
  }
  const builder = new TransactionBuilder(new Account(owner.address, owner.sequence), {
    fee: MAX_FEE_PER_OPERATION.toString(),
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime: Math.floor(now / 1000) + QUOTE_SECONDS },
  });
  if (openTrustline) {
    builder.addOperation(Operation.changeTrust({ asset: toSdkAsset(purchase.to) }));
  }
  for (const { asset, path, limit, delivers } of purchase.legs) {
    builder.addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: toSdkAsset(asset),
        sendMax: toDecimal(limit),
        destination: owner.address,
        destAsset: toSdkAsset(purchase.to),
        destAmount: toDecimal(delivers),
        path: path.slice(1, -1).map(toSdkAsset),
      }),
    );
  }
  return builder.build();
}

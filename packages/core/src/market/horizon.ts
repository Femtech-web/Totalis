import { parseAmount, type Stroops } from "../amounts";
import { horizonAssetQuery, type AssetId } from "../assets/asset";
import { getJson } from "../http";
import type { NetworkConfig } from "../network";
import { MarketSnapshot, type Level } from "./snapshot";
import { requiredPairs } from "./routes";

interface HorizonLevel {
  price_r: { n: number | string; d: number | string };
  amount: string;
}
interface HorizonBook {
  bids: HorizonLevel[];
  asks: HorizonLevel[];
}
interface HorizonPools {
  _embedded: { records: { fee_bp: number; reserves: { asset: string; amount: string }[] }[] };
}

/** Loads every book and pool the candidate routes could touch, in parallel. */
export async function loadMarket(
  network: NetworkConfig,
  sources: readonly AssetId[],
  settlement: AssetId,
): Promise<MarketSnapshot> {
  const market = new MarketSnapshot();
  await Promise.all(
    requiredPairs(sources, settlement, network.hubs).map(async ([a, b]) => {
      const [book, pools] = await Promise.all([
        getJson<HorizonBook>(
          `${network.horizonUrl}/order_book?${horizonAssetQuery("selling", a)}&${horizonAssetQuery("buying", b)}&limit=200`,
        ),
        getJson<HorizonPools>(
          `${network.horizonUrl}/liquidity_pools?reserves=${encodeURIComponent(`${a},${b}`)}&limit=1`,
        ),
      ]);
      market.setBook(b, a, asksToLevels(book.asks));
      market.setBook(a, b, bidsToLevels(book.bids));
      const pool = pools._embedded.records[0];
      if (pool) {
        const reserves: Record<AssetId, Stroops> = {};
        for (const reserve of pool.reserves) reserves[reserve.asset] = parseAmount(reserve.amount);
        market.setPool(a, b, { reserves, feeBps: BigInt(pool.fee_bp) });
      }
    }),
  );
  return market;
}

/** Asks sell the base asset, priced in counter units per base unit. */
function asksToLevels(asks: HorizonLevel[]): Level[] {
  return asks.map(({ price_r, amount }) => ({
    n: BigInt(price_r.n),
    d: BigInt(price_r.d),
    amount: parseAmount(amount),
  }));
}

/** Bids sell the counter asset, so the price a taker gives per counter unit is inverted. */
function bidsToLevels(bids: HorizonLevel[]): Level[] {
  return bids.map(({ price_r, amount }) => ({
    n: BigInt(price_r.d),
    d: BigInt(price_r.n),
    amount: parseAmount(amount),
  }));
}

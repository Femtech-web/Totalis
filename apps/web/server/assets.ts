import "server-only";
import {
  fairRate,
  loadMarket,
  NETWORKS,
  ONE,
  planPayment,
  purchasingPower,
  type NetworkName,
  type Stroops,
  type SupportedAsset,
} from "@totalis/core";
import { loadCreditMarket } from "@totalis/core/credit-market";

export interface AssetStatus {
  asset: SupportedAsset;
  /** What delivering 5 USDC would cost right now. Null when no fair route can do it. */
  cost: Stroops | null;
  /** The most USDC this asset could deliver in one payment before losing over 3%. */
  depth: Stroops;
  /** True when the market has a price, whether or not it is a fair one. */
  priced: boolean;
  collateral: { pool: string; factor: number; open: boolean }[];
}

export const SAMPLE: Stroops = 5n * ONE;
const PLENTY: Stroops = 100_000_000n * ONE;

/** The planner a checkout uses, asked about every listed asset at live prices. */
export async function loadAssetStatus(name: NetworkName): Promise<AssetStatus[]> {
  const network = NETWORKS[name];
  const usdc = network.circleUsdc;
  const [market, pools] = await Promise.all([
    loadMarket(
      network,
      network.assets.map(({ id }) => id),
      usdc,
    ),
    Promise.all(
      network.lendingPools.map((pool) =>
        loadCreditMarket(network, pool, null, usdc).catch(() => null),
      ),
    ),
  ]);
  return network.assets.map((asset) => {
    const source = [{ asset: asset.id, spendable: PLENTY }];
    const options = { hubs: network.hubs };
    const result = planPayment(market, source, usdc, SAMPLE, options);
    return {
      asset,
      cost: result.ok ? result.plan.legs[0]!.expected : null,
      depth: asset.id === usdc ? PLENTY : purchasingPower(market, source, usdc, options),
      priced: fairRate(market, asset.id, usdc, network.hubs) !== null,
      collateral: pools.flatMap((credit) => {
        const reserve = credit?.reserves.find((item) => item.asset?.id === asset.id);
        if (!credit || !reserve?.enabled || reserve.collateralFactor <= 0) return [];
        return [{ pool: credit.pool.name, factor: reserve.collateralFactor, open: credit.lending }];
      }),
    };
  });
}

import { PoolV2, type Network } from "@blend-capital/blend-sdk";
import { toSdkAsset } from "../assets/asset";
import type { NetworkConfig } from "../network";
import type { CreditMarket, CreditPosition, CreditReserve } from "./types";

/** Blend accepts new borrowing only while a pool is active (0 or 1). */
const LAST_BORROWING_STATUS = 1;

export async function loadCreditMarket(
  network: NetworkConfig,
  pool: { id: string; name: string },
  user: string | null,
  settlement: string,
): Promise<CreditMarket> {
  const connection: Network = { rpc: network.rpcUrl, passphrase: network.passphrase };
  const data = await PoolV2.load(connection, pool.id);
  const [oracle, account] = await Promise.all([
    data.loadOracle(),
    user ? data.loadUser(user) : null,
  ]);
  const byContract = new Map(
    network.assets.map((asset) => [toSdkAsset(asset.id).contractId(network.passphrase), asset]),
  );

  const position: CreditPosition = { collateralValue: 0, debtValue: 0, owed: 0n };
  const reserves: CreditReserve[] = [];
  let oracleTime = Infinity;

  for (const [contractId, reserve] of data.reserves) {
    const price = oracle.getPriceFloat(contractId);
    if (!price) continue;
    oracleTime = Math.min(oracleTime, oracle.prices.get(contractId)?.timestamp ?? Infinity);
    const asset = byContract.get(contractId) ?? null;
    const config = reserve.config as typeof reserve.config & {
      supply_cap: bigint;
      enabled: boolean;
    };
    const supply = reserve.totalSupply();
    const lendable = (supply * BigInt(config.max_util)) / 10_000_000n - reserve.totalLiabilities();
    const collateralFactor = reserve.getCollateralFactor();
    const liabilityFactor = reserve.getLiabilityFactor();

    if (account) {
      position.collateralValue += account.getCollateralFloat(reserve) * price * collateralFactor;
      position.debtValue += account.getLiabilitiesFloat(reserve) * price * liabilityFactor;
      if (asset?.id === settlement) position.owed = account.getLiabilities(reserve);
    }
    reserves.push({
      asset,
      contractId,
      price,
      collateralFactor,
      liabilityFactor,
      borrowApr: reserve.borrowApr,
      available: lendable > 0n ? lendable : 0n,
      supplyRoom: config.supply_cap > supply ? config.supply_cap - supply : 0n,
      enabled: config.enabled,
    });
  }
  return {
    pool,
    lending: data.metadata.status <= LAST_BORROWING_STATUS,
    reserves,
    position,
    oracleTime,
  };
}

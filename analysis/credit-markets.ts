/**
 * Which lending pools accept tokenized assets as collateral today, and could anyone borrow
 * against them right now?   pnpm exec tsx analysis/credit-markets.ts
 */
import { Backstop, PoolV2 } from "@blend-capital/blend-sdk";
import { getJson, toSdkAsset } from "@totalis/core";
import { mapLimit, network, save, share } from "./lib";

const BACKSTOP_V2 = "CAQQR5SWBXKIGZKPBZDH3KM5GQ5GUTPKB7JAFCINLZBC5WXPJKRG3IM7";
const KNOWN_POOLS = [
  "CAJJZSGMMM3PD7N33TAPHGBUGTB43OC73HVIK2L2G6BNGGGYOSSYBXBD",
  "CDMAVJPFXPADND3YRL4BSM3AKZWCTFMX27GLLXCML3PD62HEQS5FPVAI",
  "CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS",
];
const STATUS = [
  "active (admin)",
  "active",
  "borrowing paused (admin)",
  "borrowing paused",
  "frozen (admin)",
  "frozen",
  "setup",
];

const connection = { rpc: network.rpcUrl, passphrase: network.passphrase };
const backstop = await Backstop.load(connection, BACKSTOP_V2);
const ids = [...new Set([...backstop.config.rewardZone, ...KNOWN_POOLS])];
const codes = new Map(
  network.assets.map((asset) => [toSdkAsset(asset.id).contractId(network.passphrase), asset]),
);

const pools = await mapLimit(ids, 4, async (id) => {
  const pool = await PoolV2.load(connection, id);
  const oracle = await pool.loadOracle().catch(() => null);
  return {
    id,
    name: pool.metadata.name,
    status: STATUS[pool.metadata.status] ?? String(pool.metadata.status),
    borrowingOpen: pool.metadata.status <= 1,
    reserves: [...pool.reserves].map(([contract, reserve]) => {
      const asset = codes.get(contract);
      const price = oracle?.getPriceFloat(contract) ?? null;
      return {
        asset: asset?.code ?? contract,
        kind: asset?.kind ?? "unlisted",
        collateralFactor: reserve.getCollateralFactor(),
        supplied: Math.round(reserve.totalSupplyFloat()),
        borrowed: Math.round(reserve.totalLiabilitiesFloat()),
        price,
        suppliedUsd: price === null ? null : Math.round(reserve.totalSupplyFloat() * price),
      };
    }),
  };
});

const securities = network.assets.filter(({ kind }) => kind === "tokenized-security");
const issued = await Promise.all(
  securities.map(async (asset) => {
    const [code, issuer] = asset.id.split(":");
    const page = await getJson<{
      _embedded: {
        records: { accounts: { authorized: number }; balances: { authorized: string } }[];
      };
    }>(`${network.horizonUrl}/assets?asset_code=${code}&asset_issuer=${issuer}`);
    const record = page._embedded.records[0]!;
    const uses = pools.flatMap((pool) =>
      pool.reserves
        .filter((reserve) => reserve.asset === asset.code)
        .map((reserve) => ({ pool: pool.name, borrowingOpen: pool.borrowingOpen, ...reserve })),
    );
    const supply = Number(record.balances.authorized);
    const collateral = uses.reduce((sum, use) => sum + use.supplied, 0);
    return {
      asset: asset.code,
      issuer: asset.issuer,
      holders: record.accounts.authorized,
      heldByAccounts: Math.round(supply),
      suppliedToBlend: collateral,
      suppliedShare: share(collateral, supply),
      pools: uses.map(({ pool, borrowingOpen, collateralFactor }) => ({
        pool,
        borrowingOpen,
        collateralFactor,
      })),
    };
  }),
);

save("credit-markets", { takenAt: new Date().toISOString(), pools, issued });
for (const pool of pools) {
  console.log(`\n${pool.name}: ${pool.status}`);
  for (const r of pool.reserves) {
    console.log(
      `  ${r.asset.slice(0, 9).padEnd(10)} cf ${r.collateralFactor} supplied ${r.supplied} ($${r.suppliedUsd}) borrowed ${r.borrowed}`,
    );
  }
}
console.table(
  issued.map(({ pools: used, ...rest }) => ({ ...rest, pools: used.map((p) => p.pool).join(",") })),
);

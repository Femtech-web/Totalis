import eurc from "../../../analysis/results/purchasing-power-eurc-20261228.json" with { type: "json" };
import usdc from "../../../analysis/results/purchasing-power-usdc-20261228.json" with { type: "json" };

const at10 = ({ rows }: typeof usdc) => {
  const row = rows.find(({ amount }) => amount === 10)!;
  return {
    alone: row.settlementBalanceAlone,
    any: row.withTotalis,
    onlyByCombining: row.onlyByCombining,
    uplift: Math.round(row.upliftOverSettlementAsset),
  };
};

/** The published mainnet study. The page reads the result files, so the two cannot drift apart. */
export const reach = {
  accounts: usdc.totals.analysed,
  usdc: at10(usdc),
  eurc: at10(eurc as unknown as typeof usdc),
};

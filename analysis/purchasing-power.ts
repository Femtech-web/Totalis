/**
 * How many active Stellar accounts could not make a payment from any one balance, but could make
 * it by combining balances?
 *
 *   pnpm analysis [seed] [endLedger]
 *
 * Runs once for a merchant paid in USDC and once for EURC, over the same accounts.
 *
 * "Could make it" means our own planner found an executable plan against real order books and
 * pools, with slippage headroom, reserves, liabilities, frozen trustlines and fees respected.
 */
import {
  assetCode,
  feeAllowance,
  loadMarket,
  maximum,
  ONE,
  parseAmount,
  planPayment,
  purchasingPower,
  readHoldings,
  type FundingSource,
} from "@totalis/core";
import { loadAccounts } from "./accounts";
import { sampleCohort } from "./cohort";
import { network, save, share } from "./lib";

const seed = Number(process.argv[2] ?? 20_261_228);
const endLedger = process.argv[3] ? Number(process.argv[3]) : undefined;
const AMOUNTS = [5, 10, 25, 50, 100, 250];
const options = { hubs: network.hubs };

const startedAt = new Date().toISOString();
const cohort = await sampleCohort({
  days: 30,
  ledgers: 900,
  maximumAccounts: 4_000,
  seed,
  endLedger,
});
const accounts = await loadAccounts(cohort.accounts);
for (const code of ["USDC", "EURC"]) await study(code);

async function study(settlementCode: string) {
  const settlement = network.assets.find(
    ({ code, issuer }) => code === settlementCode && issuer === "Circle",
  )!.id;
  const market = await loadMarket(
    network,
    network.assets.map(({ id }) => id),
    settlement,
  );
  const marketTakenAt = new Date(market.takenAt).toISOString();
  const totals = {
    accounts: accounts.length,
    sharedDepositAccounts: 0,
    oneMeaningful: 0,
    twoOrMoreMeaningful: 0,
    threeOrMoreMeaningful: 0,
    holdsTokenizedSecurity: 0,
  };
  const byAmount = AMOUNTS.map((amount) => ({
    amount,
    singleBalance: 0,
    settlementBalanceAlone: 0,
    onlyByCombining: 0,
    nominallyEnoughButNotExecutable: 0,
    cannot: 0,
  }));
  const combinations = new Map<string, number>();

  for (const account of accounts) {
    if (account.data?.["config.memo_required"]) {
      totals.sharedDepositAccounts++;
      continue;
    }
    const holdings = readHoldings(account, network.assets);
    const fee = feeAllowance(3, 0);
    const sources: FundingSource[] = holdings
      .map(({ asset, spendable }) => ({
        asset: asset.id,
        spendable: asset.id === "native" ? maximum(spendable - fee, 0n) : spendable,
      }))
      .filter(({ spendable }) => spendable > 0n);

    const alone = sources.map((source) => purchasingPower(market, [source], settlement, options));
    const meaningful = alone.filter((value) => value >= ONE).length;
    if (meaningful === 1) totals.oneMeaningful++;
    if (meaningful >= 2) totals.twoOrMoreMeaningful++;
    if (meaningful >= 3) totals.threeOrMoreMeaningful++;
    if (
      holdings.some(({ asset, spendable }) => asset.kind === "tokenized-security" && spendable > 0n)
    ) {
      totals.holdsTokenizedSecurity++;
    }
    const nominal = alone.reduce((sum, value) => sum + value, 0n);

    for (const row of byAmount) {
      const amount = parseAmount(String(row.amount));
      const held = sources.find(({ asset }) => asset === settlement)?.spendable ?? 0n;
      if (held >= amount) row.settlementBalanceAlone++;
      if (alone.some((value) => value >= amount)) {
        row.singleBalance++;
        continue;
      }
      const result = planPayment(market, sources, settlement, amount, options);
      if (result.ok) {
        row.onlyByCombining++;
        const used = result.plan.legs
          .map(({ asset }) => assetCode(asset))
          .sort()
          .join(" + ");
        combinations.set(used, (combinations.get(used) ?? 0) + 1);
      } else if (nominal >= amount) {
        row.nominallyEnoughButNotExecutable++;
      } else {
        row.cannot++;
      }
    }
  }

  const people = totals.accounts - totals.sharedDepositAccounts;
  const rows = byAmount.map((row) => ({
    ...row,
    withTotalis: row.singleBalance + row.onlyByCombining,
    /** More accounts able to pay than with the settlement asset alone. */
    upliftOverSettlementAsset: share(
      row.singleBalance + row.onlyByCombining - row.settlementBalanceAlone,
      row.settlementBalanceAlone,
    ),
    onlyByCombiningShare: share(row.onlyByCombining, people),
    /** Of accounts one balance cannot cover, how many combining unlocks. */
    rescuedShareOfBlocked: share(row.onlyByCombining, people - row.singleBalance),
  }));

  save(`purchasing-power-${settlementCode.toLowerCase()}-${seed}`, {
    startedAt,
    marketTakenAt,
    seed,
    cohort: { ...cohort, accounts: undefined },
    assets: network.assets.map(({ code, issuer, id }) => ({ code, issuer, id })),
    settlement,
    totals: { ...totals, analysed: people },
    meaningfulShare: share(totals.twoOrMoreMeaningful, people),
    rows,
    combinations: [...combinations].sort((a, b) => b[1] - a[1]),
  });
  console.log(totals, `analysed ${people}`);
  console.table(rows);
  console.log([...combinations].sort((a, b) => b[1] - a[1]).slice(0, 12));
}

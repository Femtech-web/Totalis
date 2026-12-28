/**
 * How often do people convert one asset into another and then pay somebody with the result?
 * That sequence is the manual version of what one Totalis payment does.
 *
 *   pnpm exec tsx analysis/conversions.ts [seed]
 */
import { getJson, HttpError } from "@totalis/core";
import { sampleCohort } from "./cohort";
import { mapLimit, network, save, share } from "./lib";

interface OperationRecord {
  type: string;
  created_at: string;
  source_account: string;
  from?: string;
  to?: string;
  asset_type?: string;
  asset_code?: string;
  asset_issuer?: string;
  source_asset_type?: string;
  source_asset_code?: string;
  source_asset_issuer?: string;
  transaction_hash: string;
}

const seed = Number(process.argv[2] ?? 20_261_228);
const WINDOW_SECONDS = 15 * 60;
const HISTORY_DAYS = 90;
/** Accounts converting more often than this look automated and are reported separately. */
const AUTOMATED_CONVERSIONS_PER_DAY = 10;

const identify = (type?: string, code?: string, issuer?: string) =>
  type === "native" ? "native" : `${code}:${issuer}`;

const cohort = await sampleCohort({ days: 30, ledgers: 900, maximumAccounts: 700, seed });
const cutoff = Date.now() - HISTORY_DAYS * 86_400_000;

const accounts = await mapLimit(cohort.accounts, 8, async (address) => {
  try {
    const page = await getJson<{ _embedded: { records: OperationRecord[] } }>(
      `${network.horizonUrl}/accounts/${address}/operations?order=desc&limit=200`,
    );
    return { address, operations: page._embedded.records };
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
});

let analysed = 0;
let automated = 0;
let paymentsOut = 0;
let crossAssetPayments = 0;
let converters = 0;
let accountsConvertThenPay = 0;
let conversions = 0;
let convertThenPay = 0;
const gaps: number[] = [];

for (const account of accounts) {
  if (!account) continue;
  const history = account.operations
    .filter(({ created_at }) => Date.parse(created_at) >= cutoff)
    .reverse();
  const selfConversions = history.filter(
    (operation) =>
      operation.type.startsWith("path_payment") &&
      operation.from === account.address &&
      operation.to === account.address,
  );
  const first = Date.parse(history[0]?.created_at ?? "");
  const last = Date.parse(history.at(-1)?.created_at ?? "");
  const days = Math.max(1, (last - first) / 86_400_000);
  if (selfConversions.length / days > AUTOMATED_CONVERSIONS_PER_DAY) {
    automated++;
    continue;
  }
  analysed++;
  const payments = history.filter(
    (operation) =>
      (operation.type === "payment" || operation.type.startsWith("path_payment")) &&
      operation.from === account.address &&
      operation.to !== account.address,
  );
  paymentsOut += payments.length;
  crossAssetPayments += payments.filter(
    (operation) =>
      operation.type.startsWith("path_payment") &&
      identify(
        operation.source_asset_type,
        operation.source_asset_code,
        operation.source_asset_issuer,
      ) !== identify(operation.asset_type, operation.asset_code, operation.asset_issuer),
  ).length;
  if (selfConversions.length) converters++;
  conversions += selfConversions.length;

  let found = false;
  for (const conversion of selfConversions) {
    const bought = identify(conversion.asset_type, conversion.asset_code, conversion.asset_issuer);
    const at = Date.parse(conversion.created_at);
    const next = payments.find((payment) => {
      const delay = (Date.parse(payment.created_at) - at) / 1000;
      const spent = payment.type.startsWith("path_payment")
        ? identify(
            payment.source_asset_type,
            payment.source_asset_code,
            payment.source_asset_issuer,
          )
        : identify(payment.asset_type, payment.asset_code, payment.asset_issuer);
      return delay >= 0 && delay <= WINDOW_SECONDS && spent === bought;
    });
    if (!next) continue;
    convertThenPay++;
    gaps.push((Date.parse(next.created_at) - at) / 1000);
    found = true;
  }
  if (found) accountsConvertThenPay++;
}

gaps.sort((a, b) => a - b);
const result = {
  takenAt: new Date().toISOString(),
  seed,
  windowMinutes: WINDOW_SECONDS / 60,
  historyDays: HISTORY_DAYS,
  historyLimit: "latest 200 operations per account",
  latestLedger: cohort.latestLedger,
  accountsAnalysed: analysed,
  accountsExcludedAsAutomated: automated,
  paymentsToOthers: paymentsOut,
  crossAssetPayments,
  crossAssetShare: share(crossAssetPayments, paymentsOut),
  accountsThatConvert: converters,
  accountsThatConvertThenPay: accountsConvertThenPay,
  accountsThatConvertThenPayShare: share(accountsConvertThenPay, analysed),
  shareOfConverters: share(accountsConvertThenPay, converters),
  conversions,
  conversionsFollowedByPayment: convertThenPay,
  followedShare: share(convertThenPay, conversions),
  medianGapSeconds: gaps[Math.floor(gaps.length / 2)] ?? null,
};
save("conversions-before-payment", result);
console.log(result);

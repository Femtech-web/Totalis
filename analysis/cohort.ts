import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mapLimit, network, read, seededRandom, share } from "./lib";

interface PaymentRecord {
  type: string;
  from?: string;
  to?: string;
  source_account: string;
  asset_type?: string;
  asset_code?: string;
  asset_issuer?: string;
  transaction_successful: boolean;
}

export interface Cohort {
  latestLedger: number;
  firstLedger: number;
  windowDays: number;
  ledgersSampled: number;
  paymentsSeen: number;
  sendersSeen: number;
  excludedServices: number;
  accounts: string[];
}

const LEDGERS_PER_DAY = 17_280;
/** Directory tags that mark an account as a service rather than a person's wallet. */
const SERVICE_TAGS = new Set([
  "exchange",
  "custodian",
  "anchor",
  "issuer",
  "malicious",
  "unsafe",
  "obsolete-inflation-pool",
  "wallet",
  "sdf",
]);

const CACHE = new URL("./.cache/", import.meta.url);

async function serviceAccounts(): Promise<Set<string>> {
  const cache = new URL("services.json", CACHE);
  if (existsSync(cache)) return new Set(JSON.parse(readFileSync(cache, "utf8")) as string[]);
  const found = new Set<string>();
  let url: string | null = "https://api.stellar.expert/explorer/directory?limit=200";
  for (let page = 0; url && page < 60; page++) {
    const result: {
      _embedded: { records: { address: string; tags?: string[]; paging_token?: string }[] };
      _links?: { next?: { href?: string } };
    } = await read(url);
    const records = result._embedded.records;
    for (const { address, tags } of records) {
      if (tags?.some((tag) => SERVICE_TAGS.has(tag))) found.add(address);
    }
    const next = result._links?.next?.href;
    url = records.length && next ? new URL(next, "https://api.stellar.expert").toString() : null;
  }
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(cache, JSON.stringify([...found]));
  return found;
}

/**
 * Accounts that paid somebody else in randomly chosen ledgers. Sampling ledgers across the whole
 * window avoids describing one moment. Busy accounts are likelier to appear, which is noted as a
 * limitation rather than corrected for. The sample is kept in `.cache` so that every measurement
 * describes the same accounts and public Horizon is read once.
 */
export async function sampleCohort(options: {
  days: number;
  ledgers: number;
  maximumAccounts: number;
  seed: number;
  endLedger?: number;
}): Promise<Cohort> {
  const cache = new URL(
    `cohort-${options.seed}-${options.ledgers}-${options.endLedger ?? "latest"}.json`,
    CACHE,
  );
  if (existsSync(cache)) {
    const saved = JSON.parse(readFileSync(cache, "utf8")) as Cohort;
    return { ...saved, accounts: saved.accounts.slice(0, options.maximumAccounts) };
  }
  const root = await read<{ history_latest_ledger: number }>(network.horizonUrl);
  const latest = options.endLedger ?? root.history_latest_ledger;
  const span = options.days * LEDGERS_PER_DAY;
  const random = seededRandom(options.seed);
  const chosen = new Set<number>();
  while (chosen.size < options.ledgers) chosen.add(latest - Math.floor(random() * span));

  const [pages, services] = await Promise.all([
    mapLimit([...chosen], 8, (ledger) =>
      read<{ _embedded: { records: PaymentRecord[] } }>(
        `${network.horizonUrl}/ledgers/${ledger}/payments?limit=200`,
      ),
    ),
    serviceAccounts(),
  ]);

  const senders = new Set<string>();
  let paymentsSeen = 0;
  for (const { _embedded } of pages) {
    for (const record of _embedded.records) {
      const isPayment = record.type === "payment" || record.type.startsWith("path_payment");
      if (!isPayment || !record.from || record.from === record.to) continue;
      if (!record.from.startsWith("G")) continue;
      paymentsSeen++;
      senders.add(record.from);
    }
  }
  const people = [...senders].filter((address) => !services.has(address)).sort();
  for (let i = people.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [people[i], people[j]] = [people[j]!, people[i]!];
  }
  console.log(
    `${paymentsSeen} payments, ${senders.size} senders, ${services.size} known services, ${share(senders.size - people.length, senders.size)}% excluded`,
  );
  const cohort: Cohort = {
    latestLedger: latest,
    firstLedger: latest - span,
    windowDays: options.days,
    ledgersSampled: chosen.size,
    paymentsSeen,
    sendersSeen: senders.size,
    excludedServices: senders.size - people.length,
    accounts: people,
  };
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(cache, JSON.stringify(cohort));
  return { ...cohort, accounts: people.slice(0, options.maximumAccounts) };
}

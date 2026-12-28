/**
 * Independently checks docs/evidence/testnet.json against the public ledger.
 *
 *   pnpm evidence:verify
 *
 * Uses plain HTTP and no Totalis code, so a bug in our own receipt logic cannot hide here. It
 * recomputes each request id, then compares the merchant's credited amount, the outcome and the
 * payer's own effects with what was claimed.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Evidence } from "./run";

const HORIZON = "https://horizon-testnet.stellar.org";
const file = JSON.parse(
  readFileSync(new URL("../../docs/evidence/testnet.json", import.meta.url), "utf8"),
) as { merchant: string; sponsor: string; settlementContract: string; evidence: Evidence[] };

interface Transaction {
  successful: boolean;
  memo_type: string;
  memo?: string;
  source_account: string;
  fee_account: string;
  inner_transaction?: { hash: string };
}
interface Effect {
  type: string;
  account: string;
  amount?: string;
  asset_code?: string;
  asset_issuer?: string;
}
interface Operation {
  parameters?: { value: string }[];
}

async function read<T>(path: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${HORIZON}${path}`);
    if (response.ok) return (await response.json()) as T;
    if (attempt === 3) throw new Error(`${path} returned ${response.status}`);
    await new Promise((resolve) => setTimeout(resolve, 1_000 * 2 ** attempt));
  }
}
const records = async <T>(path: string) =>
  (await read<{ _embedded: { records: T[] } }>(path))._embedded.records;

const stroops = (amount: string) => {
  const [whole, fraction = ""] = amount.split(".");
  return BigInt(whole + fraction.padEnd(7, "0"));
};

/** Rebuilt from docs/architecture.md, not from our code: a prefix, then every field in order. */
function documentedId(request: NonNullable<Evidence["request"]>): Buffer {
  const fields = [
    request.version,
    request.network,
    request.to,
    request.asset,
    request.amount,
    request.title,
    request.reference,
    request.expiresAt,
    request.nonce,
    request.merchantName ?? null,
    request.returnUrl ?? null,
  ];
  return createHash("sha256")
    .update(`totalis:request:v1:${JSON.stringify(fields)}`)
    .digest();
}

async function check(evidence: Evidence): Promise<string[]> {
  const problems: string[] = [];
  const expect = (condition: boolean, problem: string) => {
    if (!condition) problems.push(problem);
  };
  expect(evidence.passed, "the run itself did not pass");
  const { request, payer } = evidence;
  for (const { hash, expect: outcome } of evidence.transactions) {
    const [transaction, effects, operations] = await Promise.all([
      read<Transaction>(`/transactions/${hash}`),
      records<Effect>(`/transactions/${hash}/effects?limit=200`),
      records<Operation>(`/transactions/${hash}/operations?limit=100&include_failed=true`),
    ]);
    expect(
      transaction.successful === (outcome === "succeeds"),
      `the ledger disagrees that it ${outcome}`,
    );
    expect(transaction.source_account === payer, "a different account paid");

    const id = documentedId(request!);
    expect(id.toString("hex") === evidence.requestId, "the request id does not match its contents");
    const carried =
      transaction.memo_type === "hash"
        ? Buffer.from(transaction.memo!, "base64").equals(id)
        : operations.some(({ parameters }) =>
            parameters?.some(({ value }) => Buffer.from(value, "base64").includes(id)),
          );
    expect(carried, "the transaction does not carry the request id");

    const [code, issuer] = request!.asset.split(":");
    const net = effects
      .filter((effect) => effect.account === request!.to)
      .filter((effect) => effect.asset_code === code && effect.asset_issuer === issuer)
      .reduce((sum, { type, amount }) => {
        if (type === "account_credited") return sum + stroops(amount!);
        if (type === "account_debited") return sum - stroops(amount!);
        return sum;
      }, 0n);
    const due = outcome === "succeeds" ? stroops(request!.amount) : 0n;
    expect(net === due, `the merchant received ${net} stroops, not ${due}`);
    if (outcome === "fails") expect(effects.length === 0, "a failed payment left effects behind");
    if (evidence.scenario === "sponsored") {
      expect(transaction.fee_account === file.sponsor, "the sponsor did not pay the fee");
    }
  }
  return problems;
}

const results = await Promise.all(
  file.evidence.map(async (evidence) => ({ evidence, problems: await check(evidence) })),
);
for (const { evidence, problems } of results) {
  const links =
    evidence.transactions.map(({ hash }) => hash.slice(0, 10)).join(", ") || "off-ledger";
  console.log(`${problems.length ? "FAIL" : "OK  "}  ${evidence.scenario.padEnd(14)} ${links}`);
  for (const problem of problems) console.log(`        ${problem}`);
}
if (results.some(({ problems }) => problems.length)) process.exitCode = 1;

/**
 * Independently checks docs/evidence/testnet.json against the public ledger.
 *
 *   pnpm evidence:verify
 *
 * Uses plain HTTP and no Totalis code, so a bug in our own receipt logic cannot hide here. It
 * recomputes each request id, then compares the merchant's credited amount, the outcome and the
 * payer's own effects with what was claimed. For a payment to another chain it asks that chain
 * directly how much the merchant was minted, and whether the mint carries this request's id.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Evidence } from "./run";

const HORIZON = "https://horizon-testnet.stellar.org";
const BASE_SEPOLIA = "https://sepolia.base.org";
const BASE_SEPOLIA_USDC = "0x036cbd53842c5426634e7929541ec2318f3dcf7e";
const ERC20_TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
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
  type: string;
  to?: string;
  amount?: string;
  parameters?: { value: string }[];
}

async function read<T>(path: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${HORIZON}${path}`).catch(() => null);
    if (response?.ok) return (await response.json()) as T;
    if (attempt === 3) throw new Error(`${path} returned ${response?.status ?? "no answer"}`);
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

interface BaseReceipt {
  status: string;
  logs: { address: string; topics: string[]; data: string }[];
}

/** A successful Base transaction that carries the request id, or null. */
async function readBase(hash: string, id: Buffer): Promise<BaseReceipt | null> {
  const response = await fetch(BASE_SEPOLIA, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "eth_getTransactionReceipt",
      params: [hash],
    }),
  });
  const { result } = (await response.json()) as { result: BaseReceipt | null };
  if (result?.status !== "0x1") return null;
  return result.logs.some(({ data }) => data.includes(id.toString("hex"))) ? result : null;
}

const topic = (address: string) => `0x${address.slice(2).toLowerCase().padStart(64, "0")}`;

/** USDC units one Base transaction moved from one side to the other. A null side is any account. */
const moved = (receipt: BaseReceipt | null, from: string | null, to: string | null): bigint =>
  (receipt?.logs ?? [])
    .filter(({ address }) => address.toLowerCase() === BASE_SEPOLIA_USDC)
    .filter(({ topics: [event, sender, recipient] }) => {
      return (
        event === ERC20_TRANSFER &&
        (from === null || sender === topic(from)) &&
        (to === null || recipient === topic(to))
      );
    })
    .reduce((sum, { data }) => sum + BigInt(data), 0n);

const NOBODY = `0x${"0".repeat(40)}`;

async function check(evidence: Evidence): Promise<string[]> {
  const problems: string[] = [];
  const expect = (condition: boolean, problem: string) => {
    if (!condition) problems.push(problem);
  };
  expect(evidence.passed, "the run itself did not pass");
  const { request } = evidence;
  const id = request && documentedId(request);
  if (id) {
    expect(id.toString("hex") === evidence.requestId, "the request id does not match its contents");
  }
  for (const { hash, expect: outcome, role, ...item } of evidence.transactions) {
    const payer = item.payer ?? evidence.payer;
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

    if (role === "cashes") {
      const { account, memo, memoType, sent } = evidence.payout!;
      const [operation] = operations;
      expect(
        transaction.memo_type === memoType && transaction.memo === memo,
        "the money does not carry the provider's memo",
      );
      expect(
        operations.length === 1 &&
          operation!.to === account &&
          stroops(operation!.amount!) === stroops(sent),
        "the provider was not sent exactly what it asked for",
      );
      continue;
    }

    const carried =
      transaction.memo_type === "hash"
        ? Buffer.from(transaction.memo!, "base64").equals(id!)
        : operations.some(({ parameters }) =>
            parameters?.some(({ value }) => Buffer.from(value, "base64").includes(id!)),
          );
    expect(carried, "the transaction does not carry the request id");
    if (outcome === "fails") expect(effects.length === 0, "a failed payment left effects behind");
    if (evidence.scenario === "sponsored") {
      expect(transaction.fee_account === file.sponsor, "the sponsor did not pay the fee");
    }

    if (role === "prepares") {
      const inside = operations.every(
        ({ type, to }) =>
          type === "change_trust" || type === "claim_claimable_balance" || to === payer,
      );
      expect(inside, "the preparation sent something out of the payer's account");
      continue;
    }
    if (role === "departs") continue;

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
    // Circle returns whatever part of its fee it did not use to the merchant.
    const kept = role === "arrives" && net > due && net - due < due / 1_000n;
    expect(net === due || kept, `the merchant received ${net} stroops, not ${due}`);
  }
  if (evidence.remote) {
    const receipt = await readBase(evidence.remote.hash, id!);
    const minted = moved(receipt, NOBODY, evidence.remote.merchant);
    const due = stroops(request!.amount) / 10n;
    expect(request!.to.endsWith(evidence.remote.merchant), "a different merchant was paid on Base");
    expect(minted === due, `Base minted ${minted} units to the merchant, not ${due}`);
  }
  if (evidence.origin) {
    const receipt = await readBase(evidence.origin.hash, id!);
    const burned = moved(receipt, evidence.origin.payer, null);
    const said = stroops(evidence.origin.burned) / 10n;
    expect(burned === said, `${burned} units left the payer on Base, not ${said}`);
    expect(burned * 10n >= stroops(request!.amount), "less left Base than the merchant asked for");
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

import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onceKey } from "../src/execution/once";
import { NETWORKS } from "../src/network";
import { findPayment, reconcile } from "../src/reconciliation/receipt";
import { createRequest, requestId } from "../src/requests/request";

const issuer = Keypair.random().publicKey();
const merchant = Keypair.random().publicKey();
const payer = Keypair.random().publicKey();
const request = createRequest({
  network: "testnet",
  to: merchant,
  asset: `USDC:${issuer}`,
  amount: "10",
  title: "Order",
});
const memo = Buffer.from(requestId(request), "hex").toString("base64");

const transaction = {
  hash: "ab".repeat(32),
  ledger: 1,
  created_at: new Date().toISOString(),
  source_account: payer,
  fee_account: payer,
  fee_charged: "300",
  successful: true,
  memo_type: "hash",
  memo,
};
const payment = (amount: string, to = merchant, code = "USDC") => ({
  type: "payment",
  from: payer,
  to,
  amount,
  asset_type: "credit_alphanum4",
  asset_code: code,
  asset_issuer: issuer,
  transaction_successful: true,
  transaction_hash: transaction.hash,
});
const conversion = (amount: string, spent: string) => ({
  ...payment(amount),
  type: "path_payment_strict_receive",
  source_amount: spent,
  source_asset_type: "native",
});

describe("reading a payment back from the ledger", () => {
  it("adds up every leg and reports what each one really cost", () => {
    const result = reconcile(request, transaction, [payment("4"), conversion("6", "55.5")]);
    expect(result).toMatchObject({
      status: "paid",
      receipt: {
        received: "10.0000000",
        method: "balances",
        legs: [{ spent: "4" }, { asset: "native", spent: "55.5", delivered: "6" }],
      },
    });
  });

  it.each([
    ["less than the price", transaction, [payment("9.9999999")]],
    ["more than the price", transaction, [payment("10"), payment("1")]],
    ["a payment to someone else", transaction, [payment("10", payer)]],
    ["a lookalike asset", transaction, [payment("10", merchant, "USDT")]],
    ["a failed transaction", { ...transaction, successful: false }, [payment("10")]],
    [
      "another request's payment",
      { ...transaction, memo: Buffer.alloc(32).toString("base64") },
      [payment("10")],
    ],
    [
      "a payment made long after expiry",
      { ...transaction, created_at: new Date((request.expiresAt + 60) * 1000).toISOString() },
      [payment("10")],
    ],
  ])("does not accept %s", (_, record, operations) => {
    expect(reconcile(request, record, operations).status).toBe("mismatch");
  });
});

describe("finding a payment without its hash", () => {
  afterEach(() => vi.unstubAllGlobals());

  const at = (hash: string, seconds: number) => ({
    ...transaction,
    hash: hash.repeat(32),
    created_at: new Date(Date.now() + seconds * 1000).toISOString(),
  });
  type Paid = ReturnType<typeof at>;

  /** A Horizon that knows some transactions, and lists only some of them for the merchant. */
  function horizon(all: Paid[], { listed = all, once }: { listed?: Paid[]; once?: Paid } = {}) {
    const row = (item: Paid) => ({
      ...payment("10"),
      transaction_hash: item.hash,
      transaction: item,
    });
    vi.stubGlobal("fetch", async (input: string) => {
      const { pathname } = new URL(input);
      const page = (records: unknown[]) => Response.json({ _embedded: { records }, _links: {} });
      if (pathname === `/accounts/${onceKey(request).publicKey()}/operations`) {
        return once ? page([{ transaction_hash: once.hash }]) : new Response(null, { status: 404 });
      }
      if (pathname === `/accounts/${merchant}/payments`) return page(listed.map(row));
      const found = all.find(({ hash }) => pathname.startsWith(`/transactions/${hash}`))!;
      return pathname.endsWith("/operations") ? page([row(found)]) : Response.json(found);
    });
  }

  it("finds it through the account it created, even when the merchant is too busy to scan", async () => {
    const paid = at("aa", 0);
    horizon([paid], { listed: [], once: paid });
    const found = await findPayment(NETWORKS.testnet, request);
    expect(found).toMatchObject({ status: "paid", receipt: { hash: paid.hash } });
  });

  it("names the earliest payment and reports the rest as duplicates", async () => {
    const [first, second] = [at("aa", 0), at("bb", 5)];
    horizon([first, second], { listed: [second, first] });
    const found = await findPayment(NETWORKS.testnet, request);
    expect(found).toMatchObject({
      status: "paid",
      receipt: { hash: first.hash },
      duplicates: [{ hash: second.hash }],
    });
  });

  it("reports nothing for a request nobody has paid", async () => {
    horizon([]);
    expect(await findPayment(NETWORKS.testnet, request)).toEqual({ status: "not_found" });
  });
});

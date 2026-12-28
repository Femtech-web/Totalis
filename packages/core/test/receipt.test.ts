import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { reconcile } from "../src/reconciliation/receipt";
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

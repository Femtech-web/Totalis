import {
  Account,
  Asset,
  Keypair,
  Memo,
  Operation,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { parseAmount } from "../src/amounts";
import { toSdkAsset } from "../src/assets/asset";
import { TotalisError } from "../src/errors";
import { buildPayment } from "../src/execution/build";
import { NETWORKS } from "../src/network";
import { createRequest, requestId } from "../src/requests/request";
import { inspectPayment, sponsorFee } from "../src/sponsorship/policy";

const network = NETWORKS.testnet;
const usdc = network.assets[1]!.id;
const payer = Keypair.random();
const merchant = Keypair.random().publicKey();
const request = createRequest({
  network: "testnet",
  to: merchant,
  asset: usdc,
  amount: "10",
  title: "Order",
});
const soon = () => Math.floor(Date.now() / 1000) + 120;

const pay = (amount: string, destination = merchant, source?: string) =>
  Operation.payment({ destination, asset: toSdkAsset(usdc), amount, source });

function envelope(
  operations: xdr.Operation[],
  { memo = requestId(request), maxTime = soon(), signed = true } = {},
): string {
  const builder = new TransactionBuilder(new Account(payer.publicKey(), "1"), {
    fee: "10000",
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime },
    memo: Memo.hash(memo),
  });
  for (const operation of operations) builder.addOperation(operation);
  const transaction = builder.build();
  if (signed) transaction.sign(payer);
  return transaction.toXDR();
}

function refusal(envelopeXdr: string): string {
  try {
    inspectPayment(network, request, envelopeXdr);
    return "accepted";
  } catch (error) {
    return (error as TotalisError).code;
  }
}

describe("what the sponsor agrees to pay for", () => {
  it("accepts a payment our own builder produced", () => {
    const leg = (asset: string, path: string[], delivers: string, limit: string) => ({
      asset,
      path,
      delivers: parseAmount(delivers),
      expected: parseAmount(limit),
      limit: parseAmount(limit),
    });
    const plan = {
      settlement: usdc,
      amount: parseAmount("10"),
      claims: [],
      legs: [leg(usdc, [usdc], "4", "4"), leg("native", ["native", usdc], "6", "61")],
    } as unknown as Parameters<typeof buildPayment>[2];
    const transaction = buildPayment(network, request, plan, {
      address: payer.publicKey(),
      sequence: "1",
    });
    transaction.sign(payer);
    const accepted = inspectPayment(network, request, transaction.toXDR());
    expect(accepted.operations).toHaveLength(2);
    expect(sponsorFee(accepted)).toBe(20_000n);
  });

  it("accepts several payments that add up to the exact amount", () => {
    expect(refusal(envelope([pay("4"), pay("6")]))).toBe("accepted");
  });

  it.each([
    ["too little", [pay("9.9999999")]],
    ["too much", [pay("10.0000001")]],
    ["someone else", [pay("10", Keypair.random().publicKey())]],
    ["an extra payment to a third party", [pay("10"), pay("1", Keypair.random().publicKey())]],
    ["another account's money", [pay("10", merchant, Keypair.random().publicKey())]],
    [
      "a different asset",
      [Operation.payment({ destination: merchant, asset: Asset.native(), amount: "10" })],
    ],
    ["an unrelated operation", [pay("10"), Operation.setOptions({ homeDomain: "example.com" })]],
    ["too many operations", Array.from({ length: 13 }, () => pay("1"))],
  ])("refuses %s", (_, operations) => {
    expect(refusal(envelope(operations))).toBe("sponsorship_denied");
  });

  it("refuses another request's payment, an unsigned one and an open-ended one", () => {
    expect(refusal(envelope([pay("10")], { memo: "ab".repeat(32) }))).toBe("sponsorship_denied");
    expect(refusal(envelope([pay("10")], { signed: false }))).toBe("sponsorship_denied");
    expect(refusal(envelope([pay("10")], { maxTime: 0 }))).toBe("sponsorship_denied");
    expect(refusal(envelope([pay("10")], { maxTime: soon() + 3_600 }))).toBe("sponsorship_denied");
    expect(refusal("not a transaction")).toBe("sponsorship_denied");
  });

  it("reports an expired quote as expired, so the customer can refresh it", () => {
    expect(refusal(envelope([pay("10")], { maxTime: soon() - 300 }))).toBe("quote_expired");
  });
});

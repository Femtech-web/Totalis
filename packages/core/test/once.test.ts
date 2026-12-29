import {
  Account,
  Keypair,
  Memo,
  Operation,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { parseAmount } from "../src/amounts";
import { toSdkAsset } from "../src/assets/asset";
import type { TotalisError } from "../src/errors";
import { buildPayment } from "../src/execution/build";
import { onceDomain, onceKey, onceOperations, onceUntil } from "../src/execution/once";
import { NETWORKS } from "../src/network";
import { createRequest, requestId } from "../src/requests/request";
import { inspectPayment } from "../src/sponsorship/policy";

const network = NETWORKS.testnet;
const payer = Keypair.random();
const sponsor = Keypair.random().publicKey();
const merchant = Keypair.random().publicKey();
const newRequest = () =>
  createRequest({
    network: "testnet",
    to: merchant,
    asset: network.circleUsdc,
    amount: "10",
    title: "Order",
  });
const request = newRequest();
const once = onceKey(request);

const payment = (source?: string) =>
  Operation.payment({
    destination: merchant,
    asset: toSdkAsset(network.circleUsdc),
    amount: "10",
    source,
  });

function verdict(operations: xdr.Operation[], signers = [payer, once], source = payer.publicKey()) {
  const builder = new TransactionBuilder(new Account(source, "1"), {
    fee: "10000",
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime: Math.floor(Date.now() / 1000) + 120 },
    memo: Memo.hash(requestId(request)),
  });
  for (const operation of operations) builder.addOperation(operation);
  const transaction = builder.build();
  transaction.sign(...signers);
  try {
    inspectPayment(network, request, transaction.toXDR(), { sponsor });
    return "accepted";
  } catch (error) {
    return (error as TotalisError).message;
  }
}

const UNPROTECTED = "The payment is not protected against being made twice.";
const FOREIGN = "The payment acts on another account.";
const UNRELATED = "The payment contains an unrelated operation.";

describe("one payment per request", () => {
  it("derives the same account for the same request and another for any other", () => {
    expect(onceKey(request).publicKey()).toBe(once.publicKey());
    expect(onceKey(newRequest()).publicKey()).not.toBe(once.publicKey());
    expect(onceUntil(onceDomain(request))).toBe(request.expiresAt);
    expect(onceUntil("example.com")).toBeNull();
  });

  it("is part of every payment our builder makes with a sponsor", () => {
    const plan = {
      settlement: network.circleUsdc,
      amount: parseAmount("10"),
      claims: [],
      legs: [
        {
          asset: network.circleUsdc,
          path: [network.circleUsdc],
          delivers: parseAmount("10"),
          expected: parseAmount("10"),
          limit: parseAmount("10"),
        },
      ],
    } as unknown as Parameters<typeof buildPayment>[2];
    const built = buildPayment(
      network,
      request,
      plan,
      { address: payer.publicKey(), sequence: "1" },
      { sponsor },
    );
    built.sign(payer);
    expect(inspectPayment(network, request, built.toXDR(), { sponsor }).operations).toHaveLength(5);
  });

  it("accepts the exact sequence and refuses a payment without it", () => {
    const guard = onceOperations(request, sponsor);
    expect(verdict([...guard, payment()])).toBe("accepted");
    expect(verdict([payment()])).toBe(UNPROTECTED);
    expect(verdict([...guard.slice(0, 3), payment()])).toBe(UNPROTECTED);
    expect(verdict([...guard, payment()], [payer])).toBe(UNPROTECTED);
    expect(verdict([...onceOperations(newRequest(), sponsor), payment()])).toBe(UNPROTECTED);
  });
});

describe("what the sponsor's own signature could be tricked into", () => {
  const guard = onceOperations(request, sponsor);
  const [begin, , options, end] = guard as [
    xdr.Operation,
    xdr.Operation,
    xdr.Operation,
    xdr.Operation,
  ];
  const id = once.publicKey();

  it.each([
    [
      "handing out XLM with the new account",
      [
        begin,
        Operation.createAccount({ destination: id, startingBalance: "100", source: sponsor }),
        options,
        end,
        payment(),
      ],
      UNPROTECTED,
    ],
    [
      "opening an account for someone else",
      [
        begin,
        Operation.createAccount({
          destination: payer.publicKey(),
          startingBalance: "0",
          source: sponsor,
        }),
        options,
        end,
        payment(),
      ],
      UNPROTECTED,
    ],
    [
      "leaving the attacker in control of the account",
      [
        begin,
        guard[1]!,
        Operation.setOptions({
          source: id,
          masterWeight: 1,
          homeDomain: onceDomain(request),
          signer: { ed25519PublicKey: sponsor, weight: 1 },
        }),
        end,
        payment(),
      ],
      UNPROTECTED,
    ],
    ["paying from the sponsor's balance", [...guard, payment(sponsor)], FOREIGN],
    [
      "emptying the sponsor",
      [
        ...guard,
        Operation.accountMerge({ destination: payer.publicKey(), source: sponsor }),
        payment(),
      ],
      FOREIGN,
    ],
    [
      "sponsoring the attacker's own reserves",
      [
        ...guard,
        Operation.beginSponsoringFutureReserves({
          sponsoredId: payer.publicKey(),
          source: sponsor,
        }),
        payment(),
      ],
      FOREIGN,
    ],
    [
      "slipping in something of the payer's",
      [...guard, Operation.setOptions({ homeDomain: "example.com" }), payment()],
      UNRELATED,
    ],
  ])("refuses %s", (_, operations, reason) => {
    expect(verdict(operations)).toBe(reason);
  });

  it("refuses a payment that names the sponsor as the payer", () => {
    expect(verdict([...guard, payment()], [payer, once], sponsor)).toBe(FOREIGN);
  });
});

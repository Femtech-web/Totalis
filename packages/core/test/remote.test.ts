import {
  Account,
  Address,
  Contract,
  Keypair,
  Memo,
  nativeToScVal,
  Operation,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { toSdkAsset } from "../src/assets/asset";
import type { TotalisError } from "../src/errors";
import { NETWORKS } from "../src/network";
import { remotePaymentArgument } from "../src/remote/build";
import { parseEvmAddress, parseRemoteAccount, remoteAccount } from "../src/remote/chain";
import { messageMatches, readMint } from "../src/remote/track";
import { createRequest, requestId } from "../src/requests/request";
import { inspectConversion, inspectPayment } from "../src/sponsorship/policy";

const network = NETWORKS.testnet;
const chain = network.bridge.chains[0]!;
const merchant = "0xb28d37B0CaA4693430a31Ea147Ad230a9366F44B";
const to = remoteAccount(chain, merchant);
const usdc = network.circleUsdc;
const fields = { network: "testnet" as const, to, asset: usdc, amount: "6", title: "Order" };
const request = createRequest(fields);
const destination = parseRemoteAccount(network.bridge.chains, to);
const payer = Keypair.random();

describe("a merchant on another chain", () => {
  it("catches a mistyped address by its checksum", () => {
    expect(parseEvmAddress(merchant.toLowerCase())).toBe(merchant);
    expect(() => parseEvmAddress(merchant.replace("b28d", "b28D"))).toThrow(/typing mistake/);
    expect(() => parseEvmAddress(`0x${"0".repeat(40)}`)).toThrow();
    expect(() => parseEvmAddress(merchant.slice(0, -1))).toThrow();
  });

  it.each([
    ["mainnet Base in a testnet request", { to: `eip155:8453:${merchant}` }],
    ["a chain we do not support", { to: `eip155:1:${merchant}` }],
    ["any asset but Circle's USDC", { asset: "native" }],
    ["more decimals than the bridge carries", { amount: "6.0000001" }],
  ])("refuses %s", (_, change) => {
    expect(() => createRequest({ ...fields, ...change })).toThrow();
  });
});

const word = (hex: string) => hex.replace(/^0x/, "").toLowerCase().padStart(64, "0");
const u32 = (value: number) => value.toString(16).padStart(8, "0");

/** Circle's v2 message: 148 bytes of header, 228 of burn body, then our hook. */
function message({ source = 27, target = 6, recipient = merchant, id = requestId(request) } = {}) {
  const header = u32(1) + u32(source) + u32(target) + "00".repeat(136);
  const body = u32(1) + "00".repeat(32) + word(recipient) + "00".repeat(160);
  const hook = Buffer.from("cctp-forward").toString("hex").padEnd(64, "0");
  return `0x${header}${body}${hook}${id}`;
}

describe("reading a delivery back", () => {
  it("accepts only a message that pays this merchant for this request", () => {
    const matches = (change = {}) => messageMatches(network, request, destination, message(change));
    expect(matches()).toBe(true);
    expect(matches({ source: 0 })).toBe(false);
    expect(matches({ target: 0 })).toBe(false);
    expect(matches({ recipient: chain.usdc })).toBe(false);
    expect(matches({ id: "ab".repeat(32) })).toBe(false);
  });

  const nonce = `0x${"77".repeat(32)}`;
  const received = {
    address: chain.messageTransmitter,
    topics: ["0xff48c13eda96b1cceacc6b9edeedc9e9db9d6226afbc30146b720c19d3addb1c", "0x", nonce],
    data: "0x",
  };
  const minted = (units: number, change = {}) => ({
    address: chain.usdc,
    topics: [
      "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
      `0x${"0".repeat(64)}`,
      `0x${word(merchant)}`,
    ],
    data: `0x${units.toString(16)}`,
    ...change,
  });
  const read = (logs: (typeof received)[], status = "0x1") =>
    readMint(request, destination, nonce, { status, logs });

  it("counts only USDC minted to the merchant by that message", () => {
    expect(read([minted(6_000_000), received])).toBe(60_000_000n);
    expect(read([minted(5_999_999), received])).toBeNull();
    expect(read([minted(6_000_000)])).toBeNull();
    expect(read([minted(6_000_000), received], "0x0")).toBeNull();
    expect(read([minted(6_000_000, { address: merchant }), received])).toBeNull();
    expect(
      read([
        minted(6_000_000, {
          topics: [minted(1).topics[0]!, `0x${word(chain.usdc)}`, `0x${word(merchant)}`],
        }),
        received,
      ]),
    ).toBeNull();
  });
});

function envelope(operations: xdr.Operation[], memo = true): string {
  const builder = new TransactionBuilder(new Account(payer.publicKey(), "1"), {
    fee: "10000",
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime: Math.floor(Date.now() / 1000) + 120 },
    ...(memo ? { memo: Memo.hash(requestId(request)) } : {}),
  });
  for (const operation of operations) builder.addOperation(operation);
  const transaction = builder.build();
  transaction.sign(payer);
  return transaction.toXDR();
}
const verdict = (run: () => unknown) => {
  try {
    run();
    return "accepted";
  } catch (error) {
    return (error as TotalisError).code;
  }
};

describe("what the sponsor accepts for a payment to another chain", () => {
  const convert = (destAmount: string, target = payer.publicKey()) =>
    Operation.pathPaymentStrictReceive({
      sendAsset: toSdkAsset("native"),
      sendMax: "50",
      destination: target,
      destAsset: toSdkAsset(usdc),
      destAmount,
      path: [],
    });

  it("allows only a conversion the payer keeps, no larger than the payment", () => {
    const check = (operations: xdr.Operation[]) =>
      verdict(() => inspectConversion(network, request, envelope(operations)));
    expect(check([convert("6.06")])).toBe("accepted");
    expect(check([convert("6.06", Keypair.random().publicKey())])).toBe("sponsorship_denied");
    expect(check([convert("500")])).toBe("sponsorship_denied");
    expect(check([convert("6"), Operation.setOptions({ homeDomain: "x.co" })])).toBe(
      "sponsorship_denied",
    );
  });

  const burn = ({
    contract = network.settlementContract!,
    messenger = network.bridge.messenger,
    fee = 1_000_000n,
    of = request,
    by = payer.publicKey(),
  } = {}) =>
    new Contract(contract).call(
      "settle_remote",
      new Address(by).toScVal(),
      remotePaymentArgument(network, of),
      new Address(messenger).toScVal(),
      nativeToScVal(fee, { type: "i128" }),
      nativeToScVal(1, { type: "u32" }),
      nativeToScVal(1, { type: "u64" }),
    );

  it.each([
    ["the exact call", {}, "accepted"],
    ["another contract", { contract: network.bridge.messenger }, "sponsorship_denied"],
    ["an unknown bridge", { messenger: network.settlementContract! }, "sponsorship_denied"],
    ["an excessive delivery fee", { fee: 30_000_000n }, "sponsorship_denied"],
    ["another request", { of: createRequest(fields) }, "sponsorship_denied"],
    ["another payer", { by: Keypair.random().publicKey() }, "sponsorship_denied"],
  ])("judges %s", (_, change, expected) => {
    const xdrs = envelope([burn(change)], false);
    expect(verdict(() => inspectPayment(network, request, xdrs))).toBe(expected);
  });

  it("refuses to settle a Base request with a payment on Stellar", () => {
    expect(verdict(() => inspectPayment(network, request, envelope([convert("6")])))).toBe(
      "sponsorship_denied",
    );
  });
});

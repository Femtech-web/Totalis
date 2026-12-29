import { Address, xdr } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NETWORKS } from "../src/network";
import { reconcile } from "../src/reconciliation/receipt";
import { inboundCall, inboundChain, listInbound, priceInbound } from "../src/remote/inbound";
import { inboundHook, readInbound } from "../src/remote/message";
import { createRequest } from "../src/requests/request";

const network = NETWORKS.testnet;
const chain = network.bridge.chains[0]!;
const merchant = "GCQ3EFKKMOVPXPXIOSJY6FGSZEFFRDRSMGXEKWLF2Y7FO6X72XW2LXJD";
const payer = "0x9d1422E3cC4Ff32d34b703Be6C0D0B15539352E7";
const fields = {
  network: "testnet" as const,
  to: merchant,
  asset: network.circleUsdc,
  amount: "0.9995",
  title: "Order",
};
const request = createRequest({ ...fields, reference: "1" });

/**
 * What Circle signed for a real transfer of 1 USDC from Base Sepolia to Stellar testnet, delivered in
 * b6b118ac0d1f756f217ccddb19f64a0d202d4d4acfb7da9c1cd0a36495f538c3. Only its hook is ours.
 */
const SIGNED =
  "00000001000000060000001b3e77f731a6c8e12e76d43a45ec33204f55b8073c450252857ac58e5b64a72789" +
  "0000000000000000000000008fe6b999dc680ccfdd5bf7eb0974218be2542daada6f9ee0786c812344d82817" +
  "ef19b648b4af120f8bd10bf658e6b99eacff24b83de86ac50b47eaf2840fe23e48179551660fd1072fba6f44" +
  "5d4a6bd7af4ab93e000003e8000003e800000001000000000000000000000000036cbd53842c5426634e7929" +
  "541ec2318f3dcf7e3de86ac50b47eaf2840fe23e48179551660fd1072fba6f445d4a6bd7af4ab93e00000000" +
  "000000000000000000000000000000000000000000000000000f42400000000000000000000000009d1422e3" +
  "cc4ff32d34b703be6c0d0b15539352e700000000000000000000000000000000000000000000000000000000" +
  "0000010400000000000000000000000000000000000000000000000000000000000000820000000000000000" +
  "000000000000000000000000000000000000000000634e78";
const message = SIGNED + inboundHook(request);
const swap = (at: number, bytes: string) =>
  message.slice(0, at * 2) + bytes + message.slice(at * 2 + bytes.length);

describe("USDC arriving from another chain", () => {
  it("reads who paid, what left them and what the merchant is sure to get", () => {
    expect(readInbound(network, request, `0x${message}`)).toEqual({
      chain,
      payer: payer.toLowerCase(),
      burned: 10_000_000n,
      guaranteed: 9_997_400n,
    });
  });

  it.each([
    ["another order", SIGNED + inboundHook(createRequest({ ...fields, reference: "2" }))],
    ["no order at all", SIGNED],
    ["a chain we do not know", swap(4, "00000000")],
    ["a transfer to another chain", swap(8, "00000006")],
    ["money that skips the forwarder", swap(184, "11".repeat(32))],
    ["a delivery only someone else can make", swap(108, "11".repeat(32))],
    ["another token", swap(152, "11".repeat(32))],
    ["too little money", swap(216, (900_000).toString(16).padStart(64, "0"))],
    ["a fee that could leave too little", swap(280, (900_000).toString(16).padStart(64, "0"))],
  ])("refuses %s", (_, altered) => {
    expect(readInbound(network, request, altered)).toBeNull();
  });
});

describe("finding payments nobody told us about", () => {
  const word = (value: bigint | number) => value.toString(16).padStart(64, "0");
  const burn = (hook: string, change: { recipient?: string; domain?: number } = {}) => ({
    transactionHash: `0x${"cd".repeat(32)}`,
    data: `0x${[
      word(1_000_000),
      change.recipient ?? message.slice(184 * 2, 216 * 2),
      word(change.domain ?? network.bridge.domain),
      word(0),
      message.slice(108 * 2, 140 * 2),
      word(260),
      word(8 * 32),
      word(1_000),
      word(hook.length / 2),
      hook.padEnd(Math.ceil(hook.length / 64) * 64, "0"),
    ].join("")}`,
  });
  const listed = async (...logs: ReturnType<typeof burn>[]) => {
    vi.stubGlobal("fetch", async (_: string, { body }: { body: string }) =>
      Response.json({
        jsonrpc: "2.0",
        id: 1,
        result: body.includes("eth_getLogs") ? logs : "0x100000",
      }),
    );
    return listInbound(network, chain);
  };
  afterEach(() => vi.unstubAllGlobals());

  it("reads the merchant from the chain's own log", async () => {
    expect(await listed(burn(inboundHook(request)))).toEqual([
      { hash: `0x${"cd".repeat(32)}`, account: merchant },
    ]);
  });

  it("ignores transfers that are not Totalis payments to Stellar", async () => {
    const hook = inboundHook(request);
    const others = [
      burn(""),
      burn("634e78"),
      burn(hook.slice(0, -2)),
      burn(hook, { domain: 6 }),
      burn(hook, { recipient: "11".repeat(32) }),
    ];
    expect(await listed(...others)).toEqual([]);
  });
});

describe("the receipt of a payment from another chain", () => {
  const usdc = { asset_type: "credit_alphanum4", asset_code: "USDC" };
  const [, issuer] = network.circleUsdc.split(":");
  const transaction = {
    hash: "ab".repeat(32),
    ledger: 1,
    created_at: new Date().toISOString(),
    source_account: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    fee_account: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    fee_charged: "212923",
    successful: true,
    memo_type: "none",
  };
  const delivery = (contract: string, amount = "0.9998700", body = message) => ({
    type: "invoke_host_function",
    transaction_successful: true,
    transaction_hash: transaction.hash,
    parameters: [
      { type: "Address", value: new Address(contract).toScVal().toXDR("base64") },
      { type: "Sym", value: xdr.ScVal.scvSymbol("mint_and_forward").toXDR("base64") },
      { type: "Bytes", value: xdr.ScVal.scvBytes(Buffer.from(body, "hex")).toXDR("base64") },
    ],
    asset_balance_changes: [
      { ...usdc, asset_issuer: issuer!, type: "mint", to: contract, amount },
      { ...usdc, asset_issuer: issuer!, type: "transfer", from: contract, to: merchant, amount },
    ],
  });

  it("counts it as paid and names the account on the other chain", () => {
    const result = reconcile(request, transaction, [delivery(network.bridge.forwarder)], network);
    expect(result).toMatchObject({
      status: "paid",
      receipt: {
        method: "bridge",
        payer: `eip155:84532:${payer}`,
        received: "0.9998700",
        legs: [{ asset: network.circleUsdc, spent: "1.0000000" }],
      },
    });
  });

  it("does not trust another contract, a smaller amount or another order", () => {
    const status = (operation: ReturnType<typeof delivery>) =>
      reconcile(request, transaction, [operation], network).status;
    expect(status(delivery(network.bridge.messenger))).toBe("mismatch");
    expect(status(delivery(network.bridge.forwarder, "0.9994999"))).toBe("mismatch");
    const other = SIGNED + inboundHook(createRequest({ ...fields, reference: "2" }));
    expect(status(delivery(network.bridge.forwarder, "0.9998700", other))).toBe("mismatch");
  });
});

describe("the price of paying from another chain", () => {
  it.each([1n, 10_000_000n, 99_990_000n, 123_456_780n, 50_000_000_000n])(
    "adds just enough for the merchant to get all of %s",
    (stroops) => {
      const amount = (stroops / 10n) * 10n;
      const { burned, fee } = priceInbound(amount, 1.3);
      expect(burned - fee).toBe(amount);
      const units = burned / 10n;
      const kept = (units * 130n + 999_999n) / 1_000_000n;
      expect(fee / 10n).toBe(kept);
    },
  );

  it("asks Circle to pay this merchant for this order, once signed", () => {
    const quote = priceInbound(9_995_000n, 1.3);
    const { to, data } = inboundCall(network, request, chain, quote);
    expect(to).toBe(chain.tokenMessenger);
    expect(data).toContain(inboundHook(request));
    expect((data.length - 10) % 64).toBe(0);
  });
});

describe("which requests can be paid from another chain", () => {
  it("offers it only for Circle's USDC, to a Stellar account", () => {
    const on = (changes: object) =>
      inboundChain(network, createRequest({ ...fields, reference: "1", ...changes }));
    expect(on({})).toBe(chain);
    expect(on({ asset: "native" })).toBeNull();
    expect(on({ amount: "1.0000001" })).toBeNull();
    expect(on({ to: `eip155:84532:${payer}` })).toBeNull();
    const { mainnet } = NETWORKS;
    const real = createRequest({ ...fields, network: "mainnet", asset: mainnet.circleUsdc });
    expect(inboundChain(mainnet, real)).toBe(mainnet.bridge.chains[0]);
    expect(inboundChain(mainnet, request)).toBeNull();
  });
});

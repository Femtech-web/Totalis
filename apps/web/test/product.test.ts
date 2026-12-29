import { createRequest, encodeRequest, MarketSnapshot, NETWORKS, ONE } from "@totalis/core";
import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { exampleWallet } from "../lib/examples";
import { nairaAvailability, type NairaTerms } from "../lib/payout";
import { describePower } from "../lib/power";
import { parseSaved } from "../lib/requests";

const { mainnet, testnet } = NETWORKS;
const id = (code: string) => mainnet.assets.find((asset) => asset.code === code)!.id;

/** Units of USDC for one of each asset, with deep books on both sides. */
function market(prices: Record<string, bigint>): MarketSnapshot {
  const snapshot = new MarketSnapshot();
  for (const [code, price] of Object.entries(prices)) {
    const amount = 100_000n * ONE;
    snapshot.setBook(id(code), mainnet.circleUsdc, [{ n: 100n, d: price, amount }]);
    snapshot.setBook(mainnet.circleUsdc, id(code), [{ n: price, d: 100n, amount }]);
  }
  return snapshot;
}

describe("a naira withdrawal inside the pilot", () => {
  const terms: NairaTerms = {
    open: true,
    smallest: 10_000,
    fee: 0,
    cost: 6.87,
    rate: 1_455,
    loss: 0.029,
    checkedAt: 1_798_527_600,
  };
  it("opens when LINK pays out, it fits the cap and the price is fair", () => {
    expect(nairaAvailability(terms, 8)).toEqual({ open: true, buying: true, reasons: [] });
  });
  it.each([
    ["the pilot is closed", {}, null],
    ["it costs more than the cap", { cost: 9.4 }, 8],
    ["the cap was lowered", {}, 1],
    ["nobody is selling", { cost: null, rate: null, loss: null }, 8],
    ["the provider is silent", { open: null }, 8],
    ["the provider is closed", { open: false }, 8],
  ])("stays closed when %s, and says why", (_, change, maximum) => {
    const { open, buying, reasons } = nairaAvailability({ ...terms, ...change }, maximum);
    expect([open, buying, reasons.length]).toEqual([false, false, 1]);
  });
  it("stops buying in a thin market, but lets accounts that hold NGNC withdraw", () => {
    const { open, buying, reasons } = nairaAvailability({ ...terms, loss: 0.031 }, 8);
    expect([open, buying]).toEqual([true, false]);
    expect(reasons).toEqual([expect.stringContaining("lose 3.10%")]);
  });
});

describe("links kept in the browser", () => {
  const token = encodeRequest(
    createRequest({
      network: "testnet",
      to: Keypair.random().publicKey(),
      asset: testnet.circleUsdc,
      amount: "5",
      title: "Print",
    }),
  );
  it("reads back what it wrote", () => {
    expect(parseSaved(JSON.stringify([{ token, createdAt: 1 }]))).toEqual([
      { token, createdAt: 1 },
    ]);
  });
  it.each([
    ["nothing", null],
    ["damaged text", "{oops"],
    ["something else", '{"a":1}'],
    ["a link that cannot be read", JSON.stringify([{ token: "abc", createdAt: 1 }])],
    ["an entry without a date", JSON.stringify([{ token }])],
  ])("survives %s", (_, raw) => {
    expect(parseSaved(raw)).toEqual([]);
  });
});

describe("the example wallets", () => {
  it.each(["testnet", "mainnet"] as const)("hold only %s's listed assets", (name) => {
    const { holdings } = exampleWallet(name);
    const listed = new Set(NETWORKS[name].assets.map((asset) => asset.id));
    expect(holdings.length).toBeGreaterThan(3);
    expect(holdings.every(({ asset }) => listed.has(asset.id))).toBe(true);
  });

  const describeAt = (amount: bigint, prices: Record<string, bigint>) =>
    describePower(
      mainnet,
      exampleWallet("mainnet"),
      market(prices),
      mainnet.circleUsdc,
      amount * ONE,
    );
  const codes = (rows: { asset: { code: string } }[]) => rows.map(({ asset }) => asset.code).sort();

  it("sorts balances by what they can do, and never sells an investment by itself", () => {
    const { groups, quote, selling } = describeAt(15n, { XLM: 11n, EURC: 105n, USTRY: 108n });
    expect(codes(groups.ready)).toEqual(["USDC"]);
    expect(codes(groups.convert)).toEqual(["EURC", "XLM"]);
    expect(codes(groups.invest)).toEqual(["USTRY"]);
    expect(codes(groups.stuck)).toEqual(["SPXU"]);
    expect(quote.result.ok).toBe(false);
    expect(selling.result.ok).toBe(true);
  });

  it("calls a holding unusable when nobody is buying it", () => {
    const { groups, selling } = describeAt(10n, {});
    expect(codes(groups.stuck)).toEqual(["EURC", "SPXU", "USTRY", "XLM"]);
    expect(groups.stuck.every(({ delivers }) => delivers === null)).toBe(true);
    expect(groups.stuck.find(({ asset }) => asset.code === "SPXU")!.note).toContain("issuer");
    expect(selling.result.ok).toBe(false);
  });

  it("can use a genuine share fund as soon as somebody buys it, with consent", () => {
    const { groups, quote, selling } = describeAt(10n, { SPXU: 1_250n });
    expect(codes(groups.invest)).toEqual(["SPXU"]);
    expect(quote.result.ok).toBe(false);
    expect(selling.result.ok).toBe(true);
  });
});

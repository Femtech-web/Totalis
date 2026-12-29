import { Keypair, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { ONE } from "../src/amounts";
import { cheapestRoute, candidatePaths } from "../src/market/routes";
import { MarketSnapshot } from "../src/market/snapshot";
import { NETWORKS } from "../src/network";
import { buildPurchase, isFairPurchase, planPurchase } from "../src/payout/purchase";

const network = NETWORKS.testnet;
const USDC = network.circleUsdc;
const XLM = "native";
const EURC = network.assets.find(({ code }) => code === "EURC")!.id;
const hubs = [XLM, USDC];

/** Two thin pools that price EURC the same, so using both is cheaper than draining one. */
function market(depth: bigint): MarketSnapshot {
  const snapshot = new MarketSnapshot();
  const pool = (a: string, b: string, first: bigint, second: bigint) =>
    snapshot.setPool(a, b, { reserves: { [a]: first * ONE, [b]: second * ONE }, feeBps: 30n });
  pool(USDC, EURC, depth, depth);
  pool(XLM, EURC, depth * 10n, depth);
  snapshot.setBook(USDC, XLM, [{ n: 1n, d: 10n, amount: 1_000_000n * ONE }]);
  snapshot.setBook(XLM, USDC, [{ n: 10n, d: 1n, amount: 1_000_000n * ONE }]);
  return snapshot;
}
const buy = (depth: bigint, amount = 10n * ONE) =>
  planPurchase(market(depth), USDC, EURC, amount, hubs)!;

describe("buying a payout provider's token", () => {
  it("splits over pools, costs less than one route, and delivers exactly", () => {
    const purchase = buy(1_000n);
    const single = cheapestRoute(market(1_000n), candidatePaths(USDC, EURC, hubs), 10n * ONE)!;
    expect(purchase.legs).toHaveLength(2);
    expect(purchase.legs.reduce((sum, { delivers }) => sum + delivers, 0n)).toBe(10n * ONE);
    expect(purchase.expected).toBeLessThan(single.cost);
    expect(purchase.limit).toBeGreaterThan(purchase.expected);
    expect(isFairPurchase(purchase)).toBe(true);
  });

  it("finds nothing when the market cannot sell that much", () => {
    expect(planPurchase(new MarketSnapshot(), USDC, EURC, ONE, hubs)).toBeNull();
    expect(planPurchase(market(5n), USDC, EURC, 100n * ONE, hubs)).toBeNull();
  });

  it("is never built above the loss every payment is held to", () => {
    const owner = { address: Keypair.random().publicKey(), sequence: "1" };
    const thin = buy(60n);
    expect(thin.loss).toBeGreaterThan(0.03);
    expect(() => buildPurchase(network, thin, owner)).toThrow("too thin");
  });

  it("only ever pays the owner, in one transaction with a limit on every route", () => {
    const owner = { address: Keypair.random().publicKey(), sequence: "1" };
    const purchase = buy(1_000n);
    const xdr = buildPurchase(network, purchase, owner, { openTrustline: true }).toXDR();
    const { operations } = TransactionBuilder.fromXDR(xdr, network.passphrase) as Transaction;
    expect(operations.map(({ type }) => type)).toEqual([
      "changeTrust",
      "pathPaymentStrictReceive",
      "pathPaymentStrictReceive",
    ]);
    for (const operation of operations) {
      if (operation.type !== "pathPaymentStrictReceive") continue;
      expect(operation.destination).toBe(owner.address);
      expect(Number(operation.sendMax)).toBeLessThan(Number(operation.destAmount) * 1.05);
    }
  });
});

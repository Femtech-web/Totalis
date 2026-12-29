import { describe, expect, it } from "vitest";
import { ONE } from "../src/amounts";
import { MarketSnapshot } from "../src/market/snapshot";
import { planPayment, purchasingPower, type FundingSource } from "../src/planning/plan";

const USDC = "USDC";
const EURC = "EURC";
const XLM = "native";
const options = { hubs: [XLM, USDC] };
const units = (value: number) => BigInt(Math.round(value * 1e7));

/** XLM is worth 0.10 and EURC 1.08, each with a small spread. */
function market(depth = 10_000) {
  const snapshot = new MarketSnapshot();
  snapshot.setBook(XLM, USDC, [{ n: 1001n, d: 100n, amount: units(depth) }]);
  snapshot.setBook(USDC, XLM, [{ n: 1001n, d: 10_000n, amount: units(depth * 10) }]);
  snapshot.setBook(EURC, USDC, [{ n: 1001n, d: 1080n, amount: units(depth) }]);
  snapshot.setBook(USDC, EURC, [{ n: 10_811n, d: 10_000n, amount: units(depth) }]);
  return snapshot;
}

const wallet = (usdc: number, xlm: number, eurc: number): FundingSource[] => [
  { asset: USDC, spendable: units(usdc) },
  { asset: XLM, spendable: units(xlm) },
  { asset: EURC, spendable: units(eurc) },
];

function planned(sources: FundingSource[], amount: number, extra = {}) {
  const result = planPayment(market(), sources, USDC, units(amount), { ...options, ...extra });
  if (!result.ok) throw new Error(`short by ${amount} (${result.shortfall.reachable})`);
  return result.plan;
}

describe("payment planning", () => {
  it("funds a payment no single balance can cover, and delivers it exactly", () => {
    const plan = planned(wallet(4, 40, 2.8), 10);
    expect(plan.legs.length).toBe(3);
    expect(plan.legs.reduce((sum, leg) => sum + leg.delivers, 0n)).toBe(units(10));
    for (const leg of plan.legs) {
      const held = wallet(4, 40, 2.8).find(({ asset }) => asset === leg.asset)!.spendable;
      expect(leg.limit).toBeLessThanOrEqual(held);
      expect(leg.expected).toBeLessThanOrEqual(leg.limit);
    }
  });

  it("uses the settlement asset alone when it is enough", () => {
    const plan = planned(wallet(12, 500, 50), 10);
    expect(plan.legs).toHaveLength(1);
    expect(plan.legs[0]).toMatchObject({ asset: USDC, limit: units(10), delivers: units(10) });
  });

  it("spends the settlement asset first and converts only the rest", () => {
    const { legs } = planned(wallet(4, 500, 3), 10);
    expect(legs.map((leg) => leg.asset)).toEqual([USDC, XLM]);
    expect(legs.map((leg) => leg.delivers)).toEqual([units(4), units(6)]);
  });

  it("still spends the settlement asset first when converting costs nothing", () => {
    const free = new MarketSnapshot();
    free.setBook(XLM, USDC, [{ n: 10n, d: 1n, amount: units(1_000) }]);
    free.setBook(USDC, XLM, [{ n: 1n, d: 10n, amount: units(1_000) }]);
    const result = planPayment(free, wallet(4, 500, 0), USDC, units(10), options);
    expect(result.ok && result.plan.legs.map((leg) => leg.asset)).toEqual([USDC, XLM]);
  });

  it("prefers one conversion over several, and leaves dust alone", () => {
    expect(planned(wallet(0, 500, 3), 10).legs.map((leg) => leg.asset)).toEqual([XLM]);
    expect(planned(wallet(0.01, 500, 3), 10).legs.map((leg) => leg.asset)).toEqual([XLM]);
  });

  it("does not add an asset it does not need", () => {
    expect(planned(wallet(9, 20, 3), 10).legs).toHaveLength(2);
  });

  it("reports what is reachable when the wallet falls short", () => {
    const result = planPayment(market(), wallet(1, 10, 1), USDC, units(10), options);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.shortfall.reachable).toBeGreaterThan(units(3));
    expect(result.shortfall.reachable).toBeLessThan(units(3.1));
  });

  it("ignores value that has no fair market", () => {
    const thin = market();
    thin.setBook(EURC, USDC, [
      { n: 1n, d: 1n, amount: units(0.5) },
      { n: 9n, d: 1n, amount: units(99) },
    ]);
    const result = planPayment(thin, wallet(4, 0, 50), USDC, units(10), options);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.shortfall.reachable).toBeLessThan(units(4.6));
  });

  it("does not spend the same market depth twice", () => {
    const shared = new MarketSnapshot();
    shared.setBook(XLM, USDC, [{ n: 10n, d: 1n, amount: units(5) }]);
    shared.setBook(EURC, XLM, [{ n: 1n, d: 10n, amount: units(1_000) }]);
    const result = planPayment(shared, wallet(0, 60, 10), USDC, units(8), options);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.shortfall.reachable).toBeLessThanOrEqual(units(5));
  });

  it("claims waiting funds only when the wallet cannot cover the payment", () => {
    const claimables = [
      { id: "small", asset: USDC, amount: units(1), needsTrustline: false },
      { id: "large", asset: USDC, amount: units(8), needsTrustline: false },
    ];
    expect(planned(wallet(12, 0, 0), 10, { claimables }).claims).toEqual([]);
    const plan = planned(wallet(4, 0, 0), 10, { claimables });
    expect(plan.claims.map((claim) => claim.id)).toEqual(["large"]);
    expect(plan.legs).toMatchObject([{ asset: USDC, delivers: units(10) }]);
  });

  it("uses what a thin market can take from a balance larger than the whole market", () => {
    const whale = [
      { asset: USDC, spendable: units(1) },
      { asset: EURC, spendable: units(1_000_000) },
    ];
    expect(purchasingPower(market(100), whale, USDC, options)).toBeGreaterThan(units(100.9));
    const short = planPayment(market(100), whale, USDC, units(500), options);
    expect(short.ok ? 0n : short.shortfall.reachable).toBeGreaterThan(units(100.9));
  });

  it("is not misled by a tiny stale pool that overpays for the first cents", () => {
    const crossed = market();
    crossed.setPool(XLM, USDC, {
      reserves: { [XLM]: units(60), [USDC]: units(12) },
      feeBps: 30n,
    });
    const result = planPayment(crossed, wallet(4, 120, 0), USDC, units(10), options);
    expect(result.ok && result.plan.legs.map(({ asset }) => asset)).toEqual([USDC, XLM]);
  });

  it("measures purchasing power after spread, not displayed value", () => {
    const power = purchasingPower(market(), wallet(4, 40, 2.8), USDC, options);
    expect(power).toBeGreaterThan(units(10.8));
    expect(power).toBeLessThan(units(4 + 4 + 2.8 * 1.08));
  });

  it("holds its invariants across many random wallets", () => {
    let seed = 42;
    const random = () => (seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31;
    for (let run = 0; run < 300; run++) {
      const sources = wallet(random() * 12, random() * 120, random() * 11);
      const amount = units(1 + random() * 30);
      const result = planPayment(market(20), sources, USDC, amount, options);
      const power = purchasingPower(market(20), sources, USDC, options);
      if (result.ok) {
        const { legs } = result.plan;
        expect(legs.reduce((sum, leg) => sum + leg.delivers, 0n)).toBe(amount);
        expect(new Set(legs.map((leg) => leg.asset)).size).toBe(legs.length);
        for (const leg of legs) {
          expect(leg.delivers).toBeGreaterThan(0n);
          expect(leg.limit).toBeLessThanOrEqual(
            sources.find(({ asset }) => asset === leg.asset)!.spendable,
          );
        }
      } else {
        expect(result.shortfall.reachable).toBeLessThan(amount);
        expect(power).toBeLessThan(amount + ONE / 100n);
      }
    }
  });

  describe("with an investment the customer agreed to sell", () => {
    const FUND = "FUND";
    const withFund = () => {
      const snapshot = market();
      // Cheaper to sell than anything else, which must not matter.
      snapshot.setBook(FUND, USDC, [{ n: 1n, d: 1n, amount: units(10_000) }]);
      snapshot.setBook(USDC, FUND, [{ n: 1n, d: 1n, amount: units(10_000) }]);
      return snapshot;
    };
    const sold = (sources: FundingSource[]) => {
      const result = planPayment(withFund(), sources, USDC, units(10), {
        ...options,
        lastResort: new Set([FUND]),
      });
      if (!result.ok) throw new Error("short");
      expect(result.plan.legs.reduce((sum, leg) => sum + leg.delivers, 0n)).toBe(units(10));
      return Object.fromEntries(
        result.plan.legs.map(({ asset, delivers }) => [asset, Number(delivers) / 1e7]),
      );
    };
    const fund = { asset: FUND, spendable: units(20) };

    it("spends every ordinary balance first and sells only what is missing", () => {
      const parts = sold([...wallet(4, 40, 1), fund]);
      expect(Object.keys(parts)).toEqual([USDC, XLM, EURC, FUND]);
      expect(parts[XLM]).toBeCloseTo(3.96, 1);
      expect(parts[EURC]).toBeCloseTo(1.07, 1);
      expect(parts[FUND]).toBeLessThan(1.1);
    });

    it("leaves the investment alone when the rest is enough", () => {
      expect(sold([...wallet(4, 500, 0), fund])).not.toHaveProperty(FUND);
    });

    it("does not add a conversion for pennies", () => {
      expect(Object.keys(sold([...wallet(4, 0.5, 0), fund]))).toEqual([USDC, FUND]);
    });

    it("still covers everything when the customer unticks the rest", () => {
      expect(sold([wallet(4, 0, 0)[0]!, fund])).toEqual({ [USDC]: 4, [FUND]: 6 });
    });
  });
});

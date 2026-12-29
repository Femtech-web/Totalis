import { describe, expect, it } from "vitest";
import { holdsThroughout } from "../src/accounts/claimable";
import { ONE } from "../src/amounts";
import type { SupportedAsset } from "../src/assets/registry";
import { borrowingCapacity, MINIMUM_HEALTH, planCredit, TARGET_HEALTH } from "../src/credit/plan";
import type { CreditMarket, CreditReserve } from "../src/credit/types";

const units = (value: number) => BigInt(Math.round(value * 1e7));
const reserve = (id: string, extra: Partial<CreditReserve>): CreditReserve => ({
  asset: { id } as SupportedAsset,
  contractId: id,
  price: 1,
  collateralFactor: 0.9,
  liabilityFactor: 1.1,
  borrowApr: 0.05,
  available: units(1_000),
  supplyRoom: units(100_000),
  enabled: true,
  ...extra,
});
const market = (extra: Partial<CreditMarket> = {}): CreditMarket => ({
  pool: { id: "pool", name: "Pool" },
  lending: true,
  reserves: [reserve("USDC", {}), reserve("native", { price: 0.1, collateralFactor: 0.75 })],
  position: { collateralValue: 0, debtValue: 0, owed: 0n },
  oracleTime: 0,
  ...extra,
});
const wallet = (usdc: number, xlm: number) => [
  { asset: "USDC", spendable: units(usdc) },
  { asset: "native", spendable: units(xlm) },
];

describe("credit planning", () => {
  it("borrows only the gap and locks only what the safety margin needs", () => {
    const result = planCredit(market(), wallet(4, 1_000), "USDC", units(10));
    if (!result.ok) throw new Error(result.reason);
    const { plan } = result;
    expect(plan.fromBalance + plan.borrow).toBe(units(10));
    expect(plan.borrow).toBe(units(6));
    expect(plan.collateral!.amount % (ONE / 100n)).toBe(0n);
    expect(plan.healthAfter).toBeGreaterThanOrEqual(TARGET_HEALTH);
    expect(plan.healthAfter).toBeLessThan(TARGET_HEALTH + 0.01);
  });

  it("uses capacity the customer already has before locking anything new", () => {
    const position = { collateralValue: 100, debtValue: 0, owed: 0n };
    const result = planCredit(market({ position }), wallet(4, 0), "USDC", units(10));
    if (!result.ok) throw new Error(result.reason);
    expect(result.plan.collateral).toBeNull();
    expect(result.plan.healthAfter).toBeGreaterThanOrEqual(MINIMUM_HEALTH);
  });

  it.each([
    ["the pool is paused", market({ lending: false }), wallet(4, 1_000)],
    ["collateral is too small", market(), wallet(4, 10)],
    [
      "the pool has nothing left to lend",
      market({ reserves: [reserve("USDC", { available: 1n }), reserve("native", {})] }),
      wallet(4, 1_000),
    ],
    ["no loan is needed", market(), wallet(10, 1_000)],
  ])("offers nothing when %s", (_, state, sources) => {
    expect(planCredit(state, sources, "USDC", units(10)).ok).toBe(false);
  });
});

describe("borrowing capacity", () => {
  it("is never more than checkout would lend, and close to it", () => {
    const [pool, held] = [market(), wallet(0, 1_000)];
    const capacity = borrowingCapacity(pool, held, "USDC")!;
    expect(capacity.collateral).toBe("native");
    expect(planCredit(pool, held, "USDC", (capacity.amount * 99n) / 100n).ok).toBe(true);
    expect(planCredit(pool, held, "USDC", (capacity.amount * 101n) / 100n).ok).toBe(false);
  });

  it("stops at what the pool has left", () => {
    const pool = market({
      reserves: [
        reserve("USDC", { available: units(3) }),
        reserve("native", { price: 0.1, collateralFactor: 0.75 }),
      ],
    });
    expect(borrowingCapacity(pool, wallet(0, 1_000), "USDC")!.amount).toBe(units(3));
  });

  it("is nothing without security, and unavailable while the pool is closed", () => {
    expect(borrowingCapacity(market(), wallet(4, 0), "USDC")!.amount).toBe(0n);
    expect(borrowingCapacity(market({ lending: false }), wallet(0, 1_000), "USDC")).toBeNull();
  });
});

describe("claim conditions", () => {
  const before = (time: number) => ({ abs_before_epoch: String(time) });

  it("requires a claim to be valid for the whole signing window", () => {
    expect(holdsThroughout({ unconditional: true }, 100, 200)).toBe(true);
    expect(holdsThroughout(before(300), 100, 200)).toBe(true);
    expect(holdsThroughout(before(150), 100, 200)).toBe(false);
    expect(holdsThroughout({ not: before(50) }, 100, 200)).toBe(true);
    expect(holdsThroughout({ and: [{ not: before(50) }, before(300)] }, 100, 200)).toBe(true);
    expect(holdsThroughout({ or: [before(50), before(300)] }, 100, 200)).toBe(true);
  });

  it("never relies on a condition it cannot evaluate", () => {
    expect(holdsThroughout({ rel_before: "3600" }, 100, 200)).toBe(false);
    expect(holdsThroughout({ not: { rel_before: "3600" } }, 100, 200)).toBe(false);
  });
});

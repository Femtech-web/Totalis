import { describe, expect, it } from "vitest";
import { MarketSnapshot } from "../src/market/snapshot";
import { ONE } from "../src/amounts";

const level = (n: bigint, d: bigint, amount: bigint) => ({ n, d, amount: amount * ONE });

describe("market snapshot", () => {
  it("walks price levels and rounds the cost against the taker", () => {
    const market = new MarketSnapshot();
    market.setBook("A", "B", [level(2n, 1n, 5n), level(3n, 1n, 5n)]);
    expect(market.fork().receiveExactly(["A", "B"], 7n * ONE)).toBe(16n * ONE);
    market.setBook("A", "B", [level(1n, 3n, 5n)]);
    expect(market.fork().receiveExactly(["A", "B"], ONE)).toBe(3_333_334n);
  });

  it("refuses an amount the book cannot fill", () => {
    const market = new MarketSnapshot();
    market.setBook("A", "B", [level(1n, 1n, 5n)]);
    expect(market.receiveExactly(["A", "B"], 6n * ONE)).toBeNull();
  });

  it("consumes shared liquidity instead of counting it twice", () => {
    const market = new MarketSnapshot();
    market.setBook("A", "H", [level(1n, 1n, 100n)]);
    market.setBook("B", "H", [level(1n, 1n, 100n)]);
    market.setBook("H", "S", [level(1n, 1n, 6n), level(2n, 1n, 6n)]);
    expect(market.receiveExactly(["A", "H", "S"], 6n * ONE)).toBe(6n * ONE);
    expect(market.receiveExactly(["B", "H", "S"], 6n * ONE)).toBe(12n * ONE);
    expect(market.receiveExactly(["B", "H", "S"], ONE)).toBeNull();
  });

  it("uses the pool only when it beats the book, and moves its reserves", () => {
    const market = new MarketSnapshot();
    market.setBook("A", "B", [level(2n, 1n, 1_000n)]);
    market.setPool("A", "B", { reserves: { A: 1_000n * ONE, B: 1_000n * ONE }, feeBps: 30n });
    const first = market.receiveExactly(["A", "B"], 10n * ONE)!;
    expect(first).toBeGreaterThan(10n * ONE);
    expect(first).toBeLessThan(11n * ONE);
    expect(market.receiveExactly(["A", "B"], 10n * ONE)!).toBeGreaterThan(first);
    expect(market.fork().receiveExactly(["A", "B"], 700n * ONE)).toBe(1_400n * ONE);
  });

  it("agrees with itself in both directions", () => {
    const market = new MarketSnapshot();
    market.setBook("A", "B", [level(107n, 100n, 50n), level(11n, 10n, 50n)]);
    const cost = market.fork().receiveExactly(["A", "B"], 60n * ONE)!;
    const received = market.fork().sendExactly(["A", "B"], cost)!;
    expect(received).toBeGreaterThanOrEqual(60n * ONE - 1n);
    expect(received).toBeLessThanOrEqual(60n * ONE + 1n);
  });
});

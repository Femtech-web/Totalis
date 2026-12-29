import { describe, expect, it } from "vitest";
import { formatAmount, parseAmount, placesFor, roundTogether } from "../src/amounts";

const shown = (parts: string[]) =>
  roundTogether(parts.map(parseAmount)).map((p) => formatAmount(p));

describe("rounding parts of one total", () => {
  it("never shows 9.99 for a 10.00 payment", () => {
    expect(shown(["4", "3.1579999", "2.8420001"])).toEqual(["4.00", "3.16", "2.84"]);
    expect(shown(["3.3333333", "3.3333333", "3.3333334"])).toEqual(["3.33", "3.33", "3.34"]);
  });

  it("always adds up to the rounded total and moves no part by a whole unit", () => {
    for (let run = 0; run < 500; run++) {
      const parts = Array.from({ length: 1 + (run % 5) }, () =>
        BigInt(Math.floor(Math.random() * 1e9)),
      );
      const rounded = roundTogether(parts);
      const total = parts.reduce((sum, part) => sum + part, 0n);
      expect(rounded.reduce((sum, part) => sum + part, 0n)).toBe((total / 100_000n) * 100_000n);
      rounded.forEach((part, index) => {
        const drift = part - parts[index]!;
        expect(drift < 100_000n && drift > -100_000n).toBe(true);
      });
    }
  });

  it("knows how many places an exact price needs", () => {
    expect(placesFor(parseAmount("10"))).toBe(2);
    expect(placesFor(parseAmount("0.0000001"))).toBe(7);
  });
});

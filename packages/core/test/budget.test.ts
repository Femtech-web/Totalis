import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ONE } from "../src/amounts";
import type { TotalisError } from "../src/errors";
import {
  assertWithinBudget,
  loadSponsorState,
  type SponsorLimits,
  type SponsorState,
} from "../src/sponsorship/budget";

const payer = Keypair.random().publicKey();
const sponsor = Keypair.random().publicKey();
const limits: SponsorLimits = {
  dailyFees: 2n * ONE,
  dailyPerPayer: 5,
  lockedReserve: 45n * ONE,
  floor: 5n * ONE,
};
const state = (change: Partial<SponsorState> = {}): SponsorState => ({
  paused: null,
  balance: 100n * ONE,
  lockedReserve: 0n,
  feesToday: 0n,
  perPayer: new Map(),
  ...change,
});
const verdict = (current: SponsorState, fee = 1n) => {
  try {
    assertWithinBudget(current, limits, payer, fee);
    return "allowed";
  } catch (error) {
    return (error as TotalisError).code;
  }
};

afterEach(() => vi.unstubAllGlobals());

describe("the sponsor's limits", () => {
  it("allows a payment within all of them", () => {
    expect(verdict(state())).toBe("allowed");
    expect(verdict(state({ feesToday: 2n * ONE - 1n }))).toBe("allowed");
  });

  it.each([
    ["the emergency stop is set", state({ paused: "Back soon." }), "payments_paused"],
    ["the day's fees are spent", state({ feesToday: 2n * ONE }), "sponsorship_denied"],
    ["one payer has had enough", state({ perPayer: new Map([[payer, 5]]) }), "sponsorship_denied"],
    ["too much XLM is locked", state({ lockedReserve: 46n * ONE }), "sponsorship_denied"],
    ["the balance nears its floor", state({ balance: 5n * ONE }), "sponsorship_denied"],
  ])("stops when %s", (_, current, code) => {
    expect(verdict(current)).toBe(code);
  });

  const now = Date.parse("2026-12-29T12:00:00Z");
  const spent = (hoursAgo: number, source = payer) => ({
    source_account: source,
    fee_account: sponsor,
    fee_charged: "100000",
    created_at: new Date(now - hoursAgo * 3_600_000).toISOString(),
  });
  const ledger = (records: unknown[], data: Record<string, string> = {}, next = false) =>
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json(
        url.includes("/transactions")
          ? { _embedded: { records }, _links: next ? { next: { href: url } } : {} }
          : {
              data,
              num_sponsoring: 6,
              balances: [{ asset_type: "native", balance: "50.0000000" }],
            },
      ),
    );

  it("counts spending from the ledger, over a rolling day", async () => {
    ledger([spent(1), spent(23), spent(25), { ...spent(2), fee_account: payer }]);
    const read = await loadSponsorState({ horizonUrl: "https://horizon.example" }, sponsor, now);
    expect(read).toMatchObject({ paused: null, feesToday: 200_000n, lockedReserve: 3n * ONE });
    expect(read.perPayer.get(payer)).toBe(2);
  });

  it("reads the emergency stop from the sponsor account", async () => {
    ledger([], { "totalis.paused": btoa("Paused for maintenance.") });
    const read = await loadSponsorState({ horizonUrl: "https://horizon.example" }, sponsor, now);
    expect(read.paused).toBe("Paused for maintenance.");
  });

  it("treats activity it cannot count as a spent budget", async () => {
    ledger(
      Array.from({ length: 200 }, () => spent(1)),
      {},
      true,
    );
    await expect(
      loadSponsorState({ horizonUrl: "https://horizon.example" }, sponsor, now),
    ).rejects.toMatchObject({ code: "sponsorship_denied" });
  });

  it.each(["/transactions", "/accounts"])(
    "says so when the sponsor's account does not exist, even if %s answers last",
    async (slow) => {
      vi.stubGlobal("fetch", async (url: string) => {
        const last = url.includes("/transactions") === (slow === "/transactions");
        await new Promise((resolve) => setTimeout(resolve, last ? 20 : 0));
        return new Response("{}", { status: 404 });
      });
      await expect(
        loadSponsorState({ horizonUrl: "https://ledger.test" }, sponsor),
      ).rejects.toThrow("The account that pays network fees is empty.");
    },
  );
});

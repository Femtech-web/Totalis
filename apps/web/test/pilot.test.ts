import { Keypair } from "@stellar/stellar-sdk";
import {
  createRequest,
  NETWORKS,
  remoteAccount,
  type NewPaymentRequest,
  type PaymentRequest,
} from "@totalis/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertPilot, baseMaximum, deliveryService, isInvited, serviceFor } from "../server/config";
import { baseProblem, NOT_INVITED } from "../lib/service";
import { describeService } from "../server/service";

const { circleUsdc, bridge } = NETWORKS.mainnet;
const [merchant, payer, stranger, sponsor, testSponsor] = Array.from({ length: 5 }, () =>
  Keypair.random(),
) as [Keypair, Keypair, Keypair, Keypair, Keypair];

const open = {
  TOTALIS_SPONSOR_SECRET: testSponsor.secret(),
  TOTALIS_MAINNET_PILOT: "on",
  TOTALIS_PILOT_ACCOUNTS: `${merchant.publicKey()}, ${payer.publicKey()}`,
  TOTALIS_MAINNET_SPONSOR_SECRET: sponsor.secret(),
  TOTALIS_PILOT_MAX: "",
  TOTALIS_MAINNET_BASE: "",
};
const set = (values: Partial<typeof open>) => {
  for (const [name, value] of Object.entries({ ...open, ...values })) {
    vi.stubEnv(name, value || undefined);
  }
};
const request = (change: Partial<NewPaymentRequest> = {}): PaymentRequest =>
  createRequest({
    network: "mainnet",
    to: merchant.publicKey(),
    asset: circleUsdc,
    amount: "5",
    title: "Pilot",
    ...change,
  });
const refusal = (work: () => unknown): string => {
  try {
    work();
  } catch (error) {
    return (error as { code: string }).code;
  }
  return "allowed";
};

beforeEach(() => set({}));
afterEach(() => vi.unstubAllEnvs());

describe("the mainnet pilot", () => {
  it.each([
    ["the switch", { TOTALIS_MAINNET_PILOT: "" }],
    ["a clear yes", { TOTALIS_MAINNET_PILOT: "maybe" }],
    ["a list of accounts", { TOTALIS_PILOT_ACCOUNTS: "" }],
    ["accounts that are not blank", { TOTALIS_PILOT_ACCOUNTS: " , " }],
  ])("stays closed without %s", (_, change) => {
    set(change);
    expect(refusal(() => serviceFor("mainnet"))).toBe("sponsorship_denied");
  });

  it("never falls back to the testnet key", () => {
    set({ TOTALIS_MAINNET_SPONSOR_SECRET: "" });
    expect(refusal(() => serviceFor("mainnet"))).toBe("network_unavailable");
    set({});
    expect(serviceFor("mainnet").sponsor.publicKey()).toBe(sponsor.publicKey());
    expect(serviceFor("testnet").sponsor.publicKey()).toBe(testSponsor.publicKey());
  });

  it("tells visitors it is closed, and names what is missing without its value", async () => {
    set({ TOTALIS_MAINNET_PILOT: "", TOTALIS_MAINNET_SPONSOR_SECRET: "SNOTAKEY" });
    const status = await describeService("mainnet");
    expect(status).toEqual({
      network: "mainnet",
      closed: "Mainnet payments are not open yet.",
      sponsor: null,
      pilot: null,
      missing: ["TOTALIS_MAINNET_PILOT", "TOTALIS_MAINNET_SPONSOR_SECRET"],
      base: { closed: "Mainnet payments are not open yet.", maximum: null },
    });
    expect(JSON.stringify(status)).not.toContain("SNOTAKEY");
  });

  it.each(["on", "ON", " on ", "true"])("reads %j as switched on", (value) => {
    set({ TOTALIS_MAINNET_PILOT: value });
    expect(refusal(() => serviceFor("mainnet"))).toBe("allowed");
  });

  it("invites Stellar and Base accounts from one list, however it is written", () => {
    const wallet = "0x9d1422E3cC4Ff32d34b703Be6C0D0B15539352E7";
    set({ TOTALIS_PILOT_ACCOUNTS: `${merchant.publicKey()}\n${wallet} ` });
    expect(isInvited(merchant.publicKey())).toBe(true);
    expect(isInvited(wallet.toLowerCase())).toBe(true);
    expect(isInvited(stranger.publicKey())).toBe(false);
    expect(isInvited(`0x${"12".repeat(20)}`)).toBe(false);
  });

  it("caps payments at 8 USDC, and the environment can only lower that", () => {
    const at = (maximum: string, amount: string) => {
      set({ TOTALIS_PILOT_MAX: maximum });
      return refusal(() =>
        assertPilot(serviceFor("mainnet"), request({ amount }), payer.publicKey()),
      );
    };
    expect(at("", "8")).toBe("allowed");
    expect(at("", "8.0000001")).toBe("sponsorship_denied");
    expect(at("1000", "8.0000001")).toBe("sponsorship_denied");
    expect(at("1", "1")).toBe("allowed");
    expect(at("1", "1.0000001")).toBe("sponsorship_denied");
  });

  it("needs both sides on the list, USDC, and Stellar settlement", () => {
    const service = serviceFor("mainnet");
    const check = (change: Partial<NewPaymentRequest>, from = payer) =>
      refusal(() => assertPilot(service, request(change), from.publicKey()));
    expect(check({})).toBe("allowed");
    expect(check({}, stranger)).toBe("sponsorship_denied");
    expect(check({ to: stranger.publicKey() })).toBe("sponsorship_denied");
    expect(check({ asset: "native", amount: "1" })).toBe("sponsorship_denied");
    const onBase = remoteAccount(bridge.chains[0]!, `0x${"12".repeat(20)}`);
    expect(check({ to: onBase })).toBe("sponsorship_denied");
  });

  it("has no contract to call, so credit and Base settlement cannot run", () => {
    expect(NETWORKS.mainnet.settlementContract).toBeNull();
  });

  it("does not limit testnet", () => {
    const { pilot } = serviceFor("testnet");
    expect(pilot).toBeNull();
  });
});

describe("paying from Base on mainnet", () => {
  const ledger = (change: { data?: Record<string, string>; feesToday?: string } = {}) =>
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json(
        url.includes("/transactions")
          ? {
              _embedded: {
                records: [
                  {
                    source_account: sponsor.publicKey(),
                    fee_account: sponsor.publicKey(),
                    fee_charged: change.feesToday ?? "0",
                    created_at: new Date().toISOString(),
                  },
                ],
              },
              _links: {},
            }
          : {
              data: change.data ?? {},
              balances: [{ asset_type: "native", balance: "15.0000000" }],
            },
      ),
    );
  const base = async () => (await describeService("mainnet")).base;
  afterEach(() => vi.unstubAllGlobals());

  it("needs its own switch as well as the pilot's", () => {
    expect(refusal(baseMaximum)).toBe("sponsorship_denied");
    set({ TOTALIS_MAINNET_BASE: "on", TOTALIS_MAINNET_PILOT: "" });
    expect(refusal(baseMaximum)).toBe("sponsorship_denied");
    set({ TOTALIS_MAINNET_BASE: "on" });
    expect(refusal(baseMaximum)).toBe("allowed");
  });

  it("opens for invited accounts only, under the pilot's cap", async () => {
    ledger();
    const wallet = `0x${"ab".repeat(20)}`;
    set({
      TOTALIS_MAINNET_BASE: "on",
      TOTALIS_PILOT_ACCOUNTS: `${merchant.publicKey()},${wallet}`,
    });
    const status = await describeService("mainnet", [merchant.publicKey(), wallet]);
    expect(status).toMatchObject({
      closed: null,
      invited: true,
      missing: [],
      base: { closed: null, maximum: "8.0000000" },
    });
    expect(baseProblem(status, "8")).toBeNull();
    expect(baseProblem(status, "8.000001")).toContain("limited to 8 USDC");
    for (const outsider of [
      [merchant.publicKey(), `0x${"cd".repeat(20)}`],
      [stranger.publicKey(), wallet],
    ]) {
      expect(baseProblem(await describeService("mainnet", outsider), "1")).toBe(NOT_INVITED);
    }
  });

  it("closes to new payments when paused, or while money is still kept for deliveries", async () => {
    set({ TOTALIS_MAINNET_BASE: "on" });
    ledger({ data: { "totalis.paused": btoa("Checking something") } });
    expect((await base()).closed).toBe("Checking something");
    ledger({ feesToday: "10000001" });
    expect((await base()).closed).toContain("today's limit");
    ledger({ feesToday: "9000000" });
    expect((await base()).closed).toBeNull();
  });

  it("can still deliver money on its way after everything is switched off", () => {
    set({ TOTALIS_MAINNET_BASE: "", TOTALIS_MAINNET_PILOT: "" });
    expect(deliveryService("mainnet").sponsor.publicKey()).toBe(sponsor.publicKey());
    set({ TOTALIS_MAINNET_SPONSOR_SECRET: "" });
    expect(refusal(() => deliveryService("mainnet"))).toBe("network_unavailable");
  });
});

import { Keypair } from "@stellar/stellar-sdk";
import {
  createRequest,
  NETWORKS,
  remoteAccount,
  type NewPaymentRequest,
  type PaymentRequest,
} from "@totalis/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertPilot, serviceFor } from "../server/config";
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
    ["the exact word", { TOTALIS_MAINNET_PILOT: "true" }],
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

  it("tells visitors it is closed instead of failing", async () => {
    set({ TOTALIS_MAINNET_PILOT: "" });
    expect(await describeService("mainnet")).toEqual({
      network: "mainnet",
      closed: "Mainnet payments are switched off.",
      sponsor: null,
      pilot: null,
    });
  });

  it("caps payments at 5 USDC, and the environment can only lower that", () => {
    const at = (maximum: string, amount: string) => {
      set({ TOTALIS_PILOT_MAX: maximum });
      return refusal(() =>
        assertPilot(serviceFor("mainnet"), request({ amount }), payer.publicKey()),
      );
    };
    expect(at("", "5")).toBe("allowed");
    expect(at("", "5.0000001")).toBe("sponsorship_denied");
    expect(at("1000", "5.0000001")).toBe("sponsorship_denied");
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

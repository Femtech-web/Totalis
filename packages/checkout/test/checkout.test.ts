import { afterEach, describe, expect, it, vi } from "vitest";
import { Totalis } from "../src/index";

const account = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const asset = "USDC:GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56";
const totalis = new Totalis({
  checkoutUrl: "https://totalis.example/",
  network: "testnet",
  account,
  asset,
  merchantName: "Shop",
});
const order = { amount: "24.5", reference: "A-1" };

afterEach(() => vi.unstubAllGlobals());

describe("merchant client", () => {
  it("creates a link that carries the whole request", () => {
    const payment = totalis.createPayment({ ...order, title: "Print" });
    expect(payment.url).toBe(`https://totalis.example/pay/${payment.token}`);
    expect(payment.id).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each([
    ["a lower amount", { amount: "24.4999999" }],
    ["another order", { reference: "A-2" }],
  ])("refuses a token with %s before asking the ledger", async (_, change) => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    const { token } = totalis.createPayment({ ...order, title: "Print" });
    await expect(totalis.verifyPayment(token, { ...order, ...change })).rejects.toThrow(
      /does not match/,
    );
    expect(network).not.toHaveBeenCalled();
  });

  it("refuses a token that pays somebody else", async () => {
    const attacker = new Totalis({
      checkoutUrl: "https://totalis.example",
      network: "testnet",
      account: "GD4D6CGHHFEASKVYGJBLZUDSGGIDGXPCT3OORHW7PHOPJ27KC26XCGZH",
      asset,
    });
    const { token } = attacker.createPayment({ ...order, title: "Print" });
    await expect(totalis.verifyPayment(token, order)).rejects.toThrow(/does not match/);
  });

  it("reports an unpaid order as open", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ _embedded: { records: [] }, _links: {} }));
    const { token } = totalis.createPayment({ ...order, title: "Print" });
    expect(await totalis.verifyPayment(token, order)).toEqual({ status: "open" });
  });
});

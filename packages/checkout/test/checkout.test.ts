import { afterEach, describe, expect, it, vi } from "vitest";
import { baseAccount, fulfilOnce, HOSTED_CHECKOUT, memoryStore, Totalis } from "../src/index";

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
    expect(await totalis.verifyPayment(token, order)).toMatchObject({ status: "open" });
  });
});

describe("defaults", () => {
  const shop = "GD4D6CGHHFEASKVYGJBLZUDSGGIDGXPCT3OORHW7PHOPJ27KC26XCGZH";

  it("asks for Circle's USDC on our hosted checkout", () => {
    const simple = new Totalis({ network: "testnet", account: shop });
    const { url, token } = simple.createPayment({ ...order, title: "Print" });
    expect(url).toBe(`${HOSTED_CHECKOUT}/pay/${token}`);
    expect(atob(token.replace(/-/g, "+").replace(/_/g, "/"))).toContain(`USDC:${account}`);
  });

  it("refuses to start without an account, or with one it cannot pay", () => {
    expect(() => new Totalis({ network: "testnet", account: "" })).toThrow(/account/);
    const wrong = new Totalis({ network: "testnet", account: "GNOTREAL" });
    expect(() => wrong.createPayment({ ...order, title: "Print" })).toThrow();
  });
});

describe("a merchant on Base", () => {
  const base = "0xb28d37B0CaA4693430a31Ea147Ad230a9366F44B";

  it("keeps test and real networks apart", () => {
    expect(baseAccount("testnet", base)).toBe(`eip155:84532:${base}`);
    expect(baseAccount("mainnet", base)).toBe(`eip155:8453:${base}`);
    const mixed = new Totalis({ network: "testnet", account: baseAccount("mainnet", base) });
    expect(() => mixed.createPayment({ ...order, title: "Print" })).toThrow();
  });
});

describe("fulfilling an order", () => {
  it("runs once for many confirmations at the same time", async () => {
    const store = memoryStore();
    const ship = vi.fn(async () => new Promise((resolve) => setTimeout(resolve, 5)));
    const ran = await Promise.all(
      Array.from({ length: 50 }, () => fulfilOnce(store, "payment", ship)),
    );
    expect(ship).toHaveBeenCalledTimes(1);
    expect(ran.filter(Boolean)).toHaveLength(1);
    expect(await fulfilOnce(store, "another", ship)).toBe(true);
  });

  it("can be tried again after it failed", async () => {
    const store = memoryStore();
    const fail = async () => Promise.reject(new Error("no label printed"));
    await expect(fulfilOnce(store, "payment", fail)).rejects.toThrow("no label printed");
    expect(await fulfilOnce(store, "payment", async () => undefined)).toBe(true);
  });
});

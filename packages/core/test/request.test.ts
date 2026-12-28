import { describe, expect, it } from "vitest";
import {
  createRequest,
  decodeRequest,
  encodeRequest,
  isExpired,
  requestId,
} from "../src/requests/request";

const base = {
  network: "testnet" as const,
  to: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  asset: "USDC:GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56",
  amount: "10",
  title: "Größe M — ₦ order",
};

describe("payment requests", () => {
  it("survives the link and keeps its id", () => {
    const request = createRequest({ ...base, merchantName: "Halden", returnUrl: "https://x.co/a" });
    const decoded = decodeRequest(encodeRequest(request));
    expect(decoded).toEqual(request);
    expect(requestId(decoded)).toBe(requestId(request));
    expect(request.amount).toBe("10.0000000");
  });

  it("gives a different id when any term changes", () => {
    const request = createRequest(base);
    const ids = new Set([
      requestId(request),
      requestId({ ...request, amount: "10.0000001" }),
      requestId({ ...request, title: "Other" }),
      requestId({ ...request, expiresAt: request.expiresAt + 1 }),
      requestId({ ...request, merchantName: "Someone else" }),
      requestId(createRequest(base)),
    ]);
    expect(ids.size).toBe(6);
  });

  it.each([
    ["a zero amount", { amount: "0" }],
    ["eight decimals", { amount: "1.00000001" }],
    ["a negative amount", { amount: "-1" }],
    ["scientific notation", { amount: "1e3" }],
    ["a bad address", { to: "GABC" }],
    ["a secret key as address", { to: `S${base.to.slice(1)}` }],
    ["an asset without issuer", { asset: "USDC" }],
    ["a script return address", { returnUrl: "javascript:alert(1)" }],
    ["a plain http return address", { returnUrl: "http://example.com" }],
    ["an empty title", { title: "  " }],
  ])("rejects %s", (_, change) => {
    expect(() => createRequest({ ...base, ...change })).toThrow();
  });

  it("rejects damaged links and expired requests", () => {
    const token = encodeRequest(createRequest(base));
    expect(() => decodeRequest(token.slice(0, -6))).toThrow(/damaged/);
    expect(() => decodeRequest("%%%")).toThrow(/damaged/);
    const request = createRequest({ ...base, expiresInSeconds: 60 });
    expect(isExpired(request)).toBe(false);
    expect(isExpired(request, Date.now() + 61_000)).toBe(true);
  });
});

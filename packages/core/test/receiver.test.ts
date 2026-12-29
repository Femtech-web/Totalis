import { afterEach, describe, expect, it, vi } from "vitest";
import { StrKey } from "@stellar/stellar-sdk";
import { assertCanReceive, countUnlisted, findReceiverProblem } from "../src/accounts/account";
import type { HorizonAccount, HorizonBalance } from "../src/accounts/account";
import { ONE } from "../src/amounts";
import { buildTrustline } from "../src/execution/trustline";
import { NETWORKS } from "../src/network";

const network = NETWORKS.testnet;
const usdc = network.circleUsdc;
const [code, issuer] = usdc.split(":") as [string, string];
const owner = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 7));

const line = (extra: Partial<HorizonBalance> = {}): HorizonBalance => ({
  asset_type: "credit_alphanum4",
  asset_code: code,
  asset_issuer: issuer,
  balance: "0",
  limit: "100",
  is_authorized: true,
  ...extra,
});
const account = (extra: Partial<HorizonAccount> = {}): HorizonAccount => ({
  id: owner,
  sequence: "1",
  subentry_count: 0,
  balances: [{ asset_type: "native", balance: "10" }, line()],
  ...extra,
});
const serve = (body: HorizonAccount | null) =>
  vi.stubGlobal("fetch", async () =>
    body ? Response.json(body) : Response.json({}, { status: 404 }),
  );

afterEach(() => vi.unstubAllGlobals());

describe("whether an account can be paid", () => {
  it.each([
    [null, account()],
    ["no_account", null],
    ["needs_memo", account({ data: { "config.memo_required": "MQ==" } })],
    ["no_trustline", account({ balances: [{ asset_type: "native", balance: "10" }] })],
    ["frozen", account({ balances: [line({ is_authorized: false })] })],
    ["full", account({ balances: [line({ balance: "96" })] })],
  ])("answers %s", async (problem, body) => {
    serve(body);
    expect(await findReceiverProblem(network, owner, usdc, 5n * ONE)).toBe(problem);
    const attempt = assertCanReceive(network, owner, usdc, 5n * ONE);
    if (problem) await expect(attempt).rejects.toMatchObject({ code: "merchant_cannot_receive" });
    else await expect(attempt).resolves.toBeUndefined();
  });

  it("is not fooled by a copy with the same code", async () => {
    serve(account({ balances: [line({ asset_issuer: owner })] }));
    expect(await findReceiverProblem(network, owner, usdc, ONE)).toBe("no_trustline");
  });

  it("counts balances it does not recognise, but not empty ones", () => {
    const copy = line({ asset_issuer: owner, balance: "5" });
    const empty = line({ asset_issuer: owner, asset_code: "NVDA", balance: "0" });
    const body = account({ balances: [line({ balance: "1" }), copy, empty] });
    expect(countUnlisted(body, network.assets)).toBe(1);
  });

  it("adds only the asset asked for, from its owner, for a short time", () => {
    const now = 1_800_000_000_000;
    const transaction = buildTrustline(network, { address: owner, sequence: "1" }, usdc, now);
    expect(transaction.source).toBe(owner);
    expect(transaction.operations).toHaveLength(1);
    expect(transaction.operations[0]).toMatchObject({
      type: "changeTrust",
      line: { code, issuer },
    });
    expect(Number(transaction.timeBounds!.maxTime)).toBe(now / 1000 + 180);
    expect(transaction.signatures).toHaveLength(0);
  });
});

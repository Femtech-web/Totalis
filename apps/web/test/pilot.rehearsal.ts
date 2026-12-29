/**
 * Rehearses the mainnet pilot with test money.
 *
 *   pnpm mainnet:rehearse
 *
 * Only the addresses differ from the real thing: "mainnet" is pointed at testnet's servers and
 * assets. The routes, the invitation list, the cap, the budget and the pause are the ones that
 * will guard real money.
 */
import { readFileSync } from "node:fs";
import { Keypair, Operation, type Transaction } from "@stellar/stellar-sdk";
import {
  approvalCall,
  buildPayment,
  buildPurchase,
  createRequest,
  encodeRequest,
  inboundCall,
  inboundChain,
  inboundIncluded,
  loadInboundFunds,
  loadMarket,
  loadWallet,
  NETWORKS,
  ONE,
  PAUSE_ENTRY,
  planPurchase,
  quoteInbound,
  quotePayment,
  remoteAccount,
  submitClassic,
  type NetworkConfig,
  type NewPaymentRequest,
  type PaymentRequest,
} from "@totalis/core";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ensureFunded, loadKeys, send } from "../../../scripts/testnet/accounts";
import { GET as service } from "../app/api/service/route";
import { GET as status } from "../app/api/status/route";
import { POST as submit } from "../app/api/submit/route";
import { sweep } from "../server/delivery";
import { buildDemoGrant } from "../server/demo-wallet";

// The routes sweep after answering. Here the sweep is called on purpose instead.
vi.mock("next/server", () => ({ after: () => undefined }));

const { testnet } = NETWORKS;
Object.assign(NETWORKS.mainnet, {
  ...testnet,
  name: "mainnet",
  access: "pilot",
  lendingPools: [],
  settlementContract: null,
} satisfies NetworkConfig);
const mainnet = NETWORKS.mainnet;

const keys = loadKeys();
const [sponsor, payer, other, stranger] = Array.from({ length: 4 }, () => Keypair.random()) as [
  Keypair,
  Keypair,
  Keypair,
  Keypair,
];
const merchant = keys.merchant.publicKey();

async function stock(owner: Keypair): Promise<void> {
  const grant = await buildDemoGrant(testnet, keys.faucet, owner.publicKey(), "split");
  grant.sign(owner);
  await submitClassic(testnet, grant, Number(grant.timeBounds!.maxTime));
}

const ask = (change: Partial<NewPaymentRequest> = {}): PaymentRequest =>
  createRequest({
    network: "mainnet",
    to: merchant,
    asset: mainnet.circleUsdc,
    amount: "8",
    title: "Pilot rehearsal",
    expiresInSeconds: 900,
    ...change,
  });

async function sign(request: PaymentRequest, from: Keypair): Promise<Transaction> {
  const quote = await quotePayment(mainnet, from.publicKey(), request.asset, request.amount, {
    sponsored: true,
  });
  if (!quote.result.ok) throw new Error("The rehearsal wallet cannot cover this");
  const transaction = buildPayment(mainnet, request, quote.result.plan, quote.wallet.payer, {
    sponsor: sponsor.publicKey(),
  });
  transaction.sign(from);
  return transaction;
}

interface Answer {
  http: number;
  status?: string;
  error?: { code: string; message: string };
  receipt?: { received: string; payer: string; method: string };
}
const read = async (response: Response): Promise<Answer> => ({
  http: response.status,
  ...((await response.json()) as Omit<Answer, "http">),
});
const post = (body: unknown) =>
  new Request("http://pilot.test/api", { method: "POST", body: JSON.stringify(body) });

async function pay(request: PaymentRequest, from = payer): Promise<Answer> {
  const transaction = await sign(request, from);
  return read(
    await submit(post({ request: encodeRequest(request), transaction: transaction.toXDR() })),
  );
}

beforeAll(async () => {
  vi.stubEnv("TOTALIS_MAINNET_PILOT", "on");
  vi.stubEnv("TOTALIS_PILOT_ACCOUNTS", [payer.publicKey(), other.publicKey(), merchant].join());
  vi.stubEnv("TOTALIS_MAINNET_SPONSOR_SECRET", sponsor.secret());
  await ensureFunded(sponsor.publicKey());
  await stock(payer);
  await stock(other);
  await stock(stranger);
});

describe("the mainnet pilot, with test money", () => {
  it("says who is invited", async () => {
    const invited = async (account: string) =>
      (await (
        await service(new Request(`http://pilot.test/?network=mainnet&account=${account}`))
      ).json()) as { closed: string | null; invited: boolean };
    expect(await invited(payer.publicKey())).toMatchObject({ closed: null, invited: true });
    expect(await invited(stranger.publicKey())).toMatchObject({ closed: null, invited: false });
  });

  it("settles an invited payment of 8 USDC exactly, once, from several balances", async () => {
    const request = ask();
    const first = await pay(request);
    expect(first).toMatchObject({ http: 200, status: "paid", receipt: { received: "8.0000000" } });
    expect(first.receipt!.payer).toBe(payer.publicKey());

    const token = encodeURIComponent(encodeRequest(request));
    const seen = await status(new Request(`http://pilot.test/?request=${token}`));
    expect(await seen.json()).toMatchObject({ status: "paid", duplicates: [] });

    const second = await pay(request, other);
    expect(second).toMatchObject({ http: 409, error: { code: "already_paid" } });
  });

  it("refuses more than 8 USDC, strangers on either side, and merchants elsewhere", async () => {
    const refused = { http: 403, error: { code: "sponsorship_denied" } };
    expect(await pay(ask({ amount: "8.0000001" }), other)).toMatchObject(refused);
    expect(await pay(ask({ amount: "1" }), stranger)).toMatchObject(refused);
    const elsewhere = ask({ amount: "1", to: keys.faucet.publicKey() });
    expect(await pay(elsewhere)).toMatchObject(refused);

    const onBase = ask({
      amount: "1",
      to: remoteAccount(testnet.bridge.chains[0]!, `0x${"12".repeat(20)}`),
    });
    const transaction = (await sign(ask({ amount: "1" }), payer)).toXDR();
    const across = await read(await submit(post({ request: encodeRequest(onBase), transaction })));
    expect(across.http).toBe(403);
  });

  it("stops at once when the operator pauses, and starts again", async () => {
    const note = (value: string | null) =>
      send(sponsor, [Operation.manageData({ name: PAUSE_ENTRY, value })]);
    await note("Checking something");
    expect(await pay(ask({ amount: "1" }))).toMatchObject({
      http: 503,
      error: { code: "payments_paused", message: "Checking something" },
    });
    await note(null);
    expect(await pay(ask({ amount: "1" }))).toMatchObject({ http: 200, status: "paid" });
  });
});

describe("a withdrawal in another currency, with test money", () => {
  it("buys the provider's token over every route it chose, in one transaction", async () => {
    const eurc = testnet.assets.find(({ code }) => code === "EURC")!.id;
    const held = async () => {
      const { holdings, payer: owner } = await loadWallet(testnet, other.publicKey());
      return { owner, eurc: holdings.find(({ asset }) => asset.id === eurc) };
    };
    const before = await held();
    const market = await loadMarket(testnet, [testnet.circleUsdc], eurc);
    const purchase = planPurchase(market, testnet.circleUsdc, eurc, ONE / 2n, testnet.hubs)!;
    const transaction = buildPurchase(testnet, purchase, before.owner, {
      openTrustline: !before.eurc,
    });
    transaction.sign(other);
    await submitClassic(testnet, transaction, Number(transaction.timeBounds!.maxTime));
    const after = await held();
    expect(after.eurc!.balance - (before.eurc?.balance ?? 0n)).toBe(ONE / 2n);
  });
});

describe("paying from Base, with test money", () => {
  it("delivers after the customer has gone and everything is switched off", async () => {
    const request = ask({ amount: "1" });
    const chain = inboundChain(mainnet, request)!;
    const secret = new URL("../../../.secrets/evm-merchant.json", import.meta.url);
    const { key } = JSON.parse(readFileSync(secret, "utf8")) as { key: string };
    const account = privateKeyToAccount(`0x${key.padStart(64, "0")}`);
    const about = async (...accounts: string[]) => {
      const query = accounts.map((address) => `&account=${address}`).join("");
      return (await service(new Request(`http://pilot.test/?network=mainnet${query}`))).json();
    };
    expect(await about(merchant, account.address)).toMatchObject({
      invited: false,
      base: { closed: "Paying from Base is not open on mainnet yet." },
    });
    vi.stubEnv("TOTALIS_MAINNET_BASE", "on");
    vi.stubEnv("TOTALIS_PILOT_ACCOUNTS", [merchant, account.address].join());
    expect(await about(merchant, account.address)).toMatchObject({
      invited: true,
      base: { closed: null, maximum: "8.0000000" },
    });

    const wallet = createWalletClient({
      account,
      chain: baseSepolia,
      transport: http(chain.rpcUrls[0]),
    });
    const included = (hash: string) =>
      vi.waitUntil(() => inboundIncluded(chain, hash), { timeout: 30_000, interval: 1_500 });
    const [quote, funds] = await Promise.all([
      quoteInbound(mainnet, request, chain),
      loadInboundFunds(chain, account.address),
    ]);
    if (funds.allowance < quote.burned) {
      await included(await wallet.sendTransaction(approvalCall(chain, quote)));
    }
    await included(await wallet.sendTransaction(inboundCall(mainnet, request, chain, quote)));

    vi.stubEnv("TOTALIS_MAINNET_BASE", undefined);
    vi.stubEnv("TOTALIS_MAINNET_PILOT", undefined);
    expect(await about()).toMatchObject({ closed: "Mainnet payments are not open yet." });
    // Nobody sends us the hash. The server has to find the payment in Base's log.
    await vi.waitUntil(async () => (await sweep("mainnet")) === 1, {
      timeout: 90_000,
      interval: 3_000,
    });
    const token = encodeURIComponent(encodeRequest(request));
    const seen = (await vi.waitUntil(
      async () => {
        const answer = await status(new Request(`http://pilot.test/?request=${token}`));
        const body = (await answer.json()) as Answer;
        return body.status === "paid" && body;
      },
      { timeout: 20_000, interval: 2_000 },
    )) as Answer;
    expect(seen.receipt!.method).toBe("bridge");
    expect(Number(seen.receipt!.received)).toBeGreaterThanOrEqual(1);
  });
});

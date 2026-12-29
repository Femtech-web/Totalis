/**
 * Runs every claim Totalis makes against the live testnet ledger and records what happened.
 *
 *   pnpm evidence            all scenarios that need nothing special
 *   pnpm evidence combined   one scenario
 *
 * The storefront scenario buys from the example shop over HTTP, so it needs both apps running:
 *
 *   SHOP_URL=http://localhost:3001 pnpm evidence storefront
 *
 * Balances are read from Horizon before and after each run. `pnpm evidence:verify` later re-reads
 * every recorded transaction without using any of this code's conclusions.
 */
import { createECDH } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { keccak_256 } from "@noble/hashes/sha3";
import { Keypair, Operation, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import {
  approvalCall,
  assertRemoteCanReceive,
  assetCode,
  BLEND_TESTNET_USDC,
  buildCashOutPayment,
  buildConversion,
  buildCreditPayment,
  buildInboundDelivery,
  buildPayment,
  buildRemotePayment,
  createRequest,
  decodeRequest,
  findCashOutPayment,
  findInbound,
  findPayment,
  inboundCall,
  inboundChain,
  inboundIncluded,
  inspectConversion,
  inspectPayment,
  loadAccount,
  loadAnchor,
  loadCashOut,
  loadDeliveryFee,
  loadInboundFunds,
  loadMarket,
  loadWallet,
  parseAmount,
  parseRemoteAccount,
  PAYOUT_PROVIDERS,
  planCredit,
  purchasingPower,
  quoteInbound,
  quotePayment,
  quoteRemote,
  remoteAccount,
  requestId,
  signInToAnchor,
  startCashOut,
  submitClassic,
  toDecimal,
  toSdkAsset,
  TotalisError,
  trackInbound,
  trackRemotePayment,
  verifyTransaction,
  type CashOutStage,
  type PaymentPlan,
  type PaymentRequest,
  type Quote,
} from "@totalis/core";
import { loadCreditMarket } from "@totalis/core/credit-market";
import { buildDemoGrant, type DemoProfile } from "../../apps/web/server/demo-wallet";
import { balanceOf, loadKeys, network, send } from "../testnet/accounts";
import { buyInvestment } from "../testnet/market";
import { writeReport } from "./report";

const OUTPUT = new URL("../../docs/evidence/testnet.json", import.meta.url);
const keys = loadKeys();
const usdc = network.circleUsdc;
const blendUsdc = BLEND_TESTNET_USDC;
const sponsor = keys.sponsor.publicKey();
const merchant = keys.merchant.publicKey();

type Balances = Record<string, string>;
export interface Evidence {
  scenario: string;
  claim: string;
  passed: boolean;
  ranAt: string;
  request?: PaymentRequest;
  requestId?: string;
  payer?: string;
  transactions: {
    hash: string;
    expect: "succeeds" | "fails";
    note: string;
    /** When it is not the scenario's main payer. */
    payer?: string;
    /** `prepares` moves money only inside the payer's own account. */
    role?: "prepares" | "departs" | "arrives" | "cashes";
  }[];
  /** Where the money came from, when the customer paid from another chain. */
  origin?: { chain: string; hash: string; payer: string; burned: string };
  /** The other chain's half of a cross-chain payment. */
  remote?: { chain: string; hash: string; merchant: string; received: string };
  /** A cash out through a payout provider. */
  payout?: {
    provider: string;
    sandbox: boolean;
    account: string;
    memo: string;
    memoType: string;
    sent: string;
  };
  payerBefore?: Balances;
  payerAfter?: Balances;
  facts: Record<string, unknown>;
}

/** A Base account we hold the key of. Money sent to it pays for the runs that start on Base. */
function evmAccount(): { address: string; key: string } {
  const file = new URL("../../.secrets/evm-merchant.json", import.meta.url);
  const curve = createECDH("secp256k1");
  if (existsSync(file)) {
    curve.setPrivateKey((JSON.parse(readFileSync(file, "utf8")) as { key: string }).key, "hex");
  } else {
    curve.generateKeys();
    writeFileSync(file, JSON.stringify({ key: curve.getPrivateKey("hex") }), { mode: 0o600 });
  }
  return {
    address: `0x${hex(keccak_256(curve.getPublicKey().subarray(1)).subarray(12))}`,
    key: curve.getPrivateKey("hex").padStart(64, "0"),
  };
}

/** Pays by selling part of an investment, after showing that nothing is sold without consent. */
async function sellInvestment(profile: DemoProfile, code: string) {
  const payer = await openWallet(profile);
  const request = newRequest("Evidence: part of an investment");
  const investments = network.assets.filter(({ kind }) => kind === "tokenized-security");
  const held = new Set(investments.map(({ id }) => id));
  // The checkout leaves investments out until the customer agrees to sell.
  const [before, quote] = await Promise.all(
    [held, new Set<string>()].map((excluded) =>
      quotePayment(network, payer.publicKey(), usdc, request.amount, { sponsored: true, excluded }),
    ),
  );
  const plan = planOf(quote!);
  const payerBefore = await balances(payer.publicKey());
  const transaction = buildPayment(network, request, plan, quote!.wallet.payer, { sponsor });
  transaction.sign(payer);
  const { hash } = await submitSponsored(request, transaction);
  const verified = await verifyTransaction(network, request, hash);
  const sold = plan.legs.find(({ asset }) => held.has(asset));
  const payerAfter = await balances(payer.publicKey());
  return {
    passed:
      verified.status === "paid" &&
      !before!.result.ok &&
      sold !== undefined &&
      Number(payerAfter[code]) > 0,
    request,
    requestId: requestId(request),
    payer: payer.publicKey(),
    transactions: [
      {
        hash,
        expect: "succeeds" as const,
        note: "sells part of the investment and pays, together",
      },
    ],
    payerBefore,
    payerAfter,
    facts: {
      soldWithoutConsent: before!.result.ok,
      mostWithoutSelling: toDecimal(before!.reachable),
      investment: sold?.asset,
      receipt: verified.status === "paid" ? verified.receipt : verified,
    },
  };
}

let faucetQueue: Promise<unknown> = Promise.resolve();

/** The faucet has one sequence number, so wallets are opened one after another. */
function openWallet(profile: DemoProfile): Promise<Keypair> {
  const task = faucetQueue.then(async () => {
    const key = Keypair.random();
    const grant = await buildDemoGrant(network, keys.faucet, key.publicKey(), profile);
    grant.sign(key);
    await submitClassic(network, grant, Number(grant.timeBounds!.maxTime));
    return key;
  });
  faucetQueue = task.catch(() => undefined);
  return task;
}

async function balances(address: string): Promise<Balances> {
  const account = await loadAccount(network, address);
  return Object.fromEntries(
    (account?.balances ?? []).map((line) => [line.asset_code ?? "XLM", line.balance]),
  );
}

const newRequest = (title: string, amount = "10", asset = usdc, to = merchant) =>
  createRequest({ network: "testnet", to, asset, amount, title });

const planOf = (quote: Quote): PaymentPlan => {
  if (!quote.result.ok) throw new Error("The wallet cannot cover this payment");
  return quote.result.plan;
};

/** Fills the test anchor's own form the way a person would. Every detail in it is invented. */
async function fillReferenceForm(url: string): Promise<void> {
  const FORM = "https://anchor-reference-server-testanchor.stellar.org";
  const post = async (path: string, token: string, body?: object) => {
    const response = await fetch(`${FORM}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error(`The test anchor's form answered ${response.status}`);
    return (await response.json()) as { sessionId: string };
  };
  const { sessionId } = await post("/start", new URL(url).searchParams.get("token")!);
  await post("/submit", sessionId, {
    amount: "5",
    name: "Test",
    surname: "Merchant",
    email: "merchant@example.com",
    bank: "000000000",
    account: "000000000",
  });
}

/** What our server does with a signed payment, minus the HTTP. */
async function submitSponsored(
  request: PaymentRequest,
  transaction: Transaction,
  inspect = inspectPayment,
) {
  const checked = inspect(network, request, transaction.toXDR(), { sponsor });
  if (checked.operations.some(({ source }) => source === sponsor)) checked.sign(keys.sponsor);
  const sponsored = TransactionBuilder.buildFeeBumpTransaction(
    keys.sponsor,
    "10000",
    checked,
    network.passphrase,
  );
  sponsored.sign(keys.sponsor);
  return submitClassic(network, sponsored, Number(checked.timeBounds!.maxTime));
}

async function post(url: string, body: object): Promise<{ status: number; body: Answer }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Answer };
}
type Answer = Record<string, unknown> & { error?: { code?: string } | string };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

const scenarios: Record<string, () => Promise<Omit<Evidence, "scenario" | "ranAt">>> = {
  async otherCurrency() {
    const payer = await openWallet("shop");
    const euro = network.assets.find(({ code }) => code === "EURC")!.id;
    const request = newRequest("Evidence: another currency", "5", euro);
    const quote = await quotePayment(network, payer.publicKey(), euro, request.amount, {
      sponsored: true,
    });
    const payerBefore = await balances(payer.publicKey());
    const transaction = buildPayment(network, request, planOf(quote), quote.wallet.payer, {
      sponsor,
    });
    transaction.sign(payer);
    const { hash } = await submitSponsored(request, transaction);
    const verified = await verifyTransaction(network, request, hash);
    return {
      claim: "A customer who holds none of the merchant's currency pays the exact amount in it.",
      passed:
        verified.status === "paid" &&
        payerBefore.EURC === undefined &&
        parseAmount(verified.receipt.received) === quote.amount,
      request,
      requestId: requestId(request),
      payer: payer.publicKey(),
      transactions: [{ hash, expect: "succeeds", note: "USDC in, exact EURC out" }],
      payerBefore,
      payerAfter: await balances(payer.publicKey()),
      facts: { receipt: verified.status === "paid" ? verified.receipt : verified },
    };
  },

  async combined() {
    const payer = await openWallet("split");
    const request = newRequest("Evidence: combined balances");
    const quote = await quotePayment(network, payer.publicKey(), usdc, request.amount);
    const alone: Record<string, string> = Object.fromEntries(
      quote.sources.map((source) => [
        assetCode(source.asset),
        toDecimal(purchasingPower(quote.market, [source], usdc, { hubs: network.hubs })),
      ]),
    );
    const payerBefore = await balances(payer.publicKey());
    const transaction = buildPayment(network, request, planOf(quote), quote.wallet.payer, {
      sponsor,
    });
    transaction.sign(payer);
    const { hash } = await submitSponsored(request, transaction);
    const verified = await verifyTransaction(network, request, hash);
    const noSingle = Object.values(alone).every((value) => parseAmount(value) < quote.amount);
    return {
      claim: "A payment that no single balance can fund completes by combining balances.",
      passed: verified.status === "paid" && noSingle && planOf(quote).legs.length > 1,
      request,
      requestId: requestId(request),
      payer: payer.publicKey(),
      transactions: [{ hash, expect: "succeeds", note: "several balances, one transaction" }],
      payerBefore,
      payerAfter: await balances(payer.publicKey()),
      facts: {
        mostEachBalanceCouldDeliverAlone: alone,
        receipt: verified.status === "paid" ? verified.receipt : verified,
      },
    };
  },

  async atomicFailure() {
    const payer = await openWallet("split");
    const request = newRequest("Evidence: failed payment");
    const quote = await quotePayment(network, payer.publicKey(), usdc, request.amount);
    const plan = planOf(quote);
    const last = plan.legs.at(-1)!;
    // The final conversion is capped far below its price, as if the market had moved.
    const broken: PaymentPlan = {
      ...plan,
      legs: [...plan.legs.slice(0, -1), { ...last, limit: last.expected / 2n }],
    };
    const transaction = buildPayment(network, request, broken, quote.wallet.payer, { sponsor });
    transaction.sign(payer);
    const payerBefore = await balances(payer.publicKey());
    let failure = "";
    try {
      await submitSponsored(request, transaction);
    } catch (error) {
      failure = error instanceof TotalisError ? `${error.code}: ${error.message}` : String(error);
    }
    const payerAfter = await balances(payer.publicKey());
    const unchanged = JSON.stringify(payerBefore) === JSON.stringify(payerAfter);
    const status = await findPayment(network, request);
    return {
      claim: "When one conversion fails, the earlier ones are undone and no balance changes.",
      passed: failure.startsWith("price_moved") && unchanged && status.status === "not_found",
      request,
      requestId: requestId(request),
      payer: payer.publicKey(),
      transactions: [
        {
          hash: hex(transaction.hash()),
          expect: "fails",
          note: "all legs but the last were affordable; the sponsor paid the fee",
        },
      ],
      payerBefore,
      payerAfter,
      facts: { shownToCustomer: failure, balancesUnchanged: unchanged },
    };
  },

  async expiredQuote() {
    const payer = await openWallet("split");
    const request = newRequest("Evidence: expired quote");
    const quote = await quotePayment(network, payer.publicKey(), usdc, request.amount);
    const past = Math.floor(Date.now() / 1000) - 5;
    const transaction = buildPayment(network, request, planOf(quote), quote.wallet.payer, {
      deadline: past,
      sponsor,
    });
    transaction.sign(payer);
    const payerBefore = await balances(payer.publicKey());
    let ours = "";
    try {
      inspectPayment(network, request, transaction.toXDR(), { sponsor });
    } catch (error) {
      ours = (error as TotalisError).code;
    }
    let ledger = "";
    try {
      await submitClassic(network, transaction, past);
    } catch (error) {
      ledger = (error as TotalisError).code;
    }
    const payerAfter = await balances(payer.publicKey());
    return {
      claim: "An expired quote is refused by our server and, without it, by Stellar itself.",
      passed:
        ours === "quote_expired" &&
        ledger === "quote_expired" &&
        JSON.stringify(payerBefore) === JSON.stringify(payerAfter),
      request,
      requestId: requestId(request),
      payer: payer.publicKey(),
      transactions: [],
      payerBefore,
      payerAfter,
      facts: { ourServer: ours, stellar: ledger },
    };
  },

  async sponsored() {
    const payer = await openWallet("split");
    // Leaves the account with only its locked reserve, so it cannot pay any fee itself.
    const quote = await quotePayment(network, payer.publicKey(), usdc, "1");
    const xlm = quote.holdings.find(({ asset }) => asset.id === "native")!.spendable;
    await send(payer, [
      Operation.payment({
        destination: keys.faucet.publicKey(),
        asset: toSdkAsset("native"),
        amount: toDecimal(xlm - 10_000n),
      }),
    ]);
    const request = newRequest("Evidence: sponsored fee", "7");
    const ready = await quotePayment(network, payer.publicKey(), usdc, request.amount, {
      sponsored: true,
    });
    const payerBefore = await balances(payer.publicKey());
    const transaction = buildPayment(network, request, planOf(ready), ready.wallet.payer, {
      sponsor,
    });
    transaction.sign(payer);
    const { hash } = await submitSponsored(request, transaction);
    const verified = await verifyTransaction(network, request, hash);
    const payerAfter = await balances(payer.publicKey());
    return {
      claim: "A customer with no spendable XLM can pay, because the fee is sponsored.",
      passed:
        verified.status === "paid" &&
        verified.receipt.feePaidBy === keys.sponsor.publicKey() &&
        payerBefore.XLM === payerAfter.XLM,
      request,
      requestId: requestId(request),
      payer: payer.publicKey(),
      transactions: [{ hash, expect: "succeeds", note: "fee paid by the sponsor account" }],
      payerBefore,
      payerAfter,
      facts: {
        spendableXlm: toDecimal(
          ready.holdings.find(({ asset }) => asset.id === "native")!.spendable,
        ),
        receipt: verified.status === "paid" ? verified.receipt : verified,
      },
    };
  },

  async credit() {
    const payer = await openWallet("credit");
    const request = newRequest("Evidence: collateral-backed payment", "10", blendUsdc);
    const pool = network.lendingPools[0]!;
    const quote = await quotePayment(network, payer.publicKey(), blendUsdc, request.amount, {
      sponsored: true,
    });
    const market = await loadCreditMarket(network, pool, payer.publicKey(), blendUsdc);
    const credit = planCredit(market, quote.sources, blendUsdc, quote.amount);
    if (!credit.ok) throw new Error(credit.reason);
    const payerBefore = await balances(payer.publicKey());
    const transaction = await buildCreditPayment(network, request, credit.plan, quote.wallet.payer);
    transaction.sign(payer);
    const { hash } = await submitSponsored(request, transaction);
    const verified = await verifyTransaction(network, request, hash);
    const position = (await loadCreditMarket(network, pool, payer.publicKey(), blendUsdc)).position;

    let duplicate = "accepted";
    try {
      const again = await quotePayment(network, payer.publicKey(), blendUsdc, request.amount);
      await buildCreditPayment(
        network,
        request,
        { ...credit.plan, fromBalance: 0n, borrow: quote.amount },
        again.wallet.payer,
      );
    } catch (error) {
      duplicate = (error as TotalisError).code;
    }
    return {
      claim:
        "A customer pays with their USDC plus a loan against XLM they keep, and cannot settle the same request twice.",
      passed:
        verified.status === "paid" &&
        verified.receipt.method === "credit" &&
        position.owed >= credit.plan.borrow &&
        duplicate === "already_paid",
      request,
      requestId: requestId(request),
      payer: payer.publicKey(),
      transactions: [{ hash, expect: "succeeds", note: "one call to the settlement contract" }],
      payerBefore,
      payerAfter: await balances(payer.publicKey()),
      facts: {
        approved: {
          fromBalance: toDecimal(credit.plan.fromBalance),
          borrow: toDecimal(credit.plan.borrow),
          collateral: credit.plan.collateral && {
            asset: credit.plan.collateral.asset,
            amount: toDecimal(credit.plan.collateral.amount),
          },
          healthAfter: credit.plan.healthAfter,
        },
        debtBefore: toDecimal(market.position.owed),
        debtAfter: toDecimal(position.owed),
        secondAttempt: duplicate,
        receipt: verified.status === "paid" ? verified.receipt : verified,
      },
    };
  },

  async creditFailure() {
    const payer = await openWallet("credit");
    const request = newRequest("Evidence: failed credit payment", "10", blendUsdc);
    const pool = network.lendingPools[0]!;
    const quote = await quotePayment(network, payer.publicKey(), blendUsdc, request.amount, {
      sponsored: true,
    });
    const market = await loadCreditMarket(network, pool, payer.publicKey(), blendUsdc);
    const credit = planCredit(market, quote.sources, blendUsdc, quote.amount);
    if (!credit.ok) throw new Error(credit.reason);
    const transaction = await buildCreditPayment(network, request, credit.plan, {
      ...quote.wallet.payer,
      sequence: (BigInt(quote.wallet.payer.sequence) + 1n).toString(),
    });
    transaction.sign(payer);
    // The USDC this quote relies on is spent elsewhere after signing.
    await send(payer, [
      Operation.payment({
        destination: keys.faucet.publicKey(),
        asset: toSdkAsset(blendUsdc),
        amount: "1",
      }),
    ]);
    const payerBefore = await balances(payer.publicKey());
    let failure = "";
    try {
      await submitSponsored(request, transaction);
    } catch (error) {
      failure = error instanceof TotalisError ? `${error.code}: ${error.message}` : String(error);
    }
    const payerAfter = await balances(payer.publicKey());
    const position = (await loadCreditMarket(network, pool, payer.publicKey(), blendUsdc)).position;
    return {
      claim: "A credit payment that fails leaves no loan, no locked collateral and no payment.",
      passed:
        failure !== "" &&
        position.owed === 0n &&
        position.collateralValue === 0 &&
        JSON.stringify(payerBefore) === JSON.stringify(payerAfter),
      request,
      requestId: requestId(request),
      payer: payer.publicKey(),
      transactions: [
        {
          hash: hex(transaction.hash()),
          expect: "fails",
          note: "the customer's USDC no longer covered their share",
        },
      ],
      payerBefore,
      payerAfter,
      facts: {
        shownToCustomer: failure,
        debtAfter: toDecimal(position.owed),
        collateralValueAfter: position.collateralValue,
      },
    };
  },

  async paidTwice() {
    const [first, second] = await Promise.all([openWallet("split"), openWallet("split")]);
    const request = newRequest("Evidence: paid twice at once");
    // Both customers approve before either payment reaches the ledger.
    const signed = await Promise.all(
      [first, second].map(async (payer) => {
        const quote = await quotePayment(network, payer.publicKey(), usdc, request.amount, {
          sponsored: true,
        });
        const transaction = buildPayment(network, request, planOf(quote), quote.wallet.payer, {
          sponsor,
        });
        transaction.sign(payer);
        const before = await balances(payer.publicKey());
        return { payer, transaction, before };
      }),
    );
    const outcomes = await Promise.all(
      signed.map(async ({ payer, transaction, before }) => {
        const error = await submitSponsored(request, transaction).then(
          () => null,
          (cause: unknown) => (cause instanceof TotalisError ? cause.code : String(cause)),
        );
        const after = await balances(payer.publicKey());
        return {
          payer: payer.publicKey(),
          hash: hex(transaction.hash()),
          error,
          unchanged: JSON.stringify(before) === JSON.stringify(after),
          before,
          after,
        };
      }),
    );
    const winner = outcomes.find(({ error }) => error === null);
    const loser = outcomes.find(({ error }) => error !== null);
    if (!winner || !loser) throw new Error(`Unexpected outcomes: ${JSON.stringify(outcomes)}`);
    const found = await findPayment(network, request);
    return {
      claim:
        "Two customers pay the same request in the same moment. The ledger takes one and returns the other whole.",
      passed:
        loser.error === "already_paid" &&
        loser.unchanged &&
        found.status === "paid" &&
        !found.duplicates &&
        found.receipt.payer === winner.payer,
      request,
      requestId: requestId(request),
      payer: winner.payer,
      transactions: [
        { hash: winner.hash, expect: "succeeds", note: "the payment that counted" },
        {
          hash: loser.hash,
          expect: "fails",
          note: "the second payment, refused by Stellar itself",
          payer: loser.payer,
        },
      ],
      payerBefore: winner.before,
      payerAfter: winner.after,
      facts: { shownToSecondCustomer: loser.error, secondCustomerUnchanged: loser.unchanged },
    };
  },

  async borrowAfterPaid() {
    const payer = await openWallet("credit");
    const request = newRequest("Evidence: already paid from balance", "3", blendUsdc);
    const quote = await quotePayment(network, payer.publicKey(), blendUsdc, request.amount, {
      sponsored: true,
    });
    const payerBefore = await balances(payer.publicKey());
    const transaction = buildPayment(network, request, planOf(quote), quote.wallet.payer, {
      sponsor,
    });
    transaction.sign(payer);
    const { hash } = await submitSponsored(request, transaction);
    const pool = network.lendingPools[0]!;
    const market = await loadCreditMarket(network, pool, payer.publicKey(), blendUsdc);
    const again = await loadWallet(network, payer.publicKey());
    const sources = again.holdings.map(({ asset, spendable }) => ({ asset: asset.id, spendable }));
    const credit = planCredit(market, sources, blendUsdc, quote.amount);
    if (!credit.ok) throw new Error(credit.reason);
    const refused = await buildCreditPayment(network, request, credit.plan, again.payer).then(
      () => "accepted",
      (cause: TotalisError) => cause.code,
    );
    return {
      claim: "A request already paid from a balance cannot be paid again with a loan.",
      passed: refused === "already_paid",
      request,
      requestId: requestId(request),
      payer: payer.publicKey(),
      transactions: [{ hash, expect: "succeeds", note: "paid from balance" }],
      payerBefore,
      payerAfter: await balances(payer.publicKey()),
      facts: { settlementContractSays: refused },
    };
  },

  async crossChain() {
    const payer = await openWallet("split");
    const chain = network.bridge.chains[0]!;
    const request = newRequest(
      "Evidence: merchant paid on Base",
      "6",
      usdc,
      remoteAccount(chain, evmAccount().address),
    );
    const destination = parseRemoteAccount(network.bridge.chains, request.to);
    await assertRemoteCanReceive(destination);
    const deliveryFee = await loadDeliveryFee(network, request);
    const quote = async () => {
      const wallet = await loadWallet(network, payer.publicKey());
      const market = await loadMarket(
        network,
        wallet.holdings.map(({ asset }) => asset.id),
        usdc,
      );
      return quoteRemote(network, wallet, market, request, deliveryFee, { sponsored: true });
    };
    const payerBefore = await balances(payer.publicKey());
    const first = await quote();
    const conversion = buildConversion(network, request, planOf(first), first.wallet.payer);
    conversion.sign(payer);
    const prepared = await submitSponsored(request, conversion, inspectConversion);
    const ready = await quote();
    const burn = await buildRemotePayment(network, request, deliveryFee, ready.wallet.payer);
    burn.sign(payer);
    const { hash } = await submitSponsored(request, burn);
    const departedAt = Date.now();

    const stages: string[] = [];
    let receipt = await trackRemotePayment(network, request, hash);
    while (receipt?.stage !== "settled" && Date.now() - departedAt < 90_000) {
      if (receipt && stages.at(-1) !== receipt.stage) stages.push(receipt.stage);
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      receipt = await trackRemotePayment(network, request, hash);
    }
    if (!receipt?.destination) throw new Error(`Not delivered: ${JSON.stringify(receipt)}`);
    const seconds = Math.round((Date.now() - departedAt) / 1000);

    const resumed = await trackRemotePayment(network, request);
    const twice = await buildRemotePayment(network, request, deliveryFee, {
      ...ready.wallet.payer,
      sequence: (BigInt(ready.wallet.payer.sequence) + 1n).toString(),
    }).then(
      () => "accepted",
      (cause: TotalisError) => cause.code,
    );
    return {
      claim:
        "A customer pays with several Stellar balances and the merchant receives exact USDC on Base.",
      passed:
        first.approvals === 2 &&
        ready.approvals === 1 &&
        receipt.destination.received === request.amount &&
        resumed?.source.hash === hash &&
        twice === "already_paid",
      request,
      requestId: requestId(request),
      payer: payer.publicKey(),
      transactions: [
        { hash: prepared.hash, expect: "succeeds", note: "converts to USDC", role: "prepares" },
        { hash, expect: "succeeds", note: "burns it for Base", role: "departs" },
      ],
      remote: {
        chain: chain.name,
        hash: receipt.destination.hash,
        merchant: destination.address,
        received: receipt.destination.received,
      },
      payerBefore,
      payerAfter: await balances(payer.publicKey()),
      facts: {
        stages: [...stages, receipt.stage],
        secondsFromStellarToBase: seconds,
        foundAgainWithoutAHash: resumed?.stage,
        secondAttempt: twice,
        receipt,
      },
    };
  },

  async cashOut() {
    const seller = await openWallet("shop");
    const anchor = await loadAnchor(network, PAYOUT_PROVIDERS.find(({ id }) => id === "sdf-test")!);
    const account = seller.publicKey();
    const sign = async (envelope: string) => {
      const transaction = TransactionBuilder.fromXDR(envelope, network.passphrase);
      transaction.sign(seller);
      return transaction.toXDR();
    };
    const amount = parseAmount("5");
    const payerBefore = await balances(account);
    const token = await signInToAnchor(network, anchor, account, sign);
    const { id, url } = await startCashOut(anchor, token, account, amount);
    await fillReferenceForm(url);
    const until = async (stage: CashOutStage) => {
      for (let attempt = 0; attempt < 45; attempt++) {
        const state = await loadCashOut(anchor, token, id);
        if (state.stage === stage) return state;
        await new Promise((resolve) => setTimeout(resolve, 2_000));
      }
      throw new Error(`The provider never reported ${stage}`);
    };
    const ready = await until("ready");
    const before = await findCashOutPayment(network, anchor, ready, account);
    const { payer } = await loadWallet(network, account);
    const payment = buildCashOutPayment(network, anchor, ready, payer, amount);
    payment.sign(seller);
    const { hash } = await submitClassic(network, payment, Number(payment.timeBounds!.maxTime));
    const after = await findCashOutPayment(network, anchor, ready, account);
    const done = await until("completed");
    return {
      claim:
        "SANDBOX: a merchant cashes out USDC through the Stellar test anchor, which reports the payout complete. No bank is paid.",
      passed: before === null && after === hash && done.matchedPayment === hash,
      payer: account,
      transactions: [
        {
          hash,
          expect: "succeeds",
          note: "USDC sent to the provider with its memo",
          role: "cashes",
        },
      ],
      payout: {
        provider: anchor.provider.domain,
        sandbox: true,
        account: ready.payTo!.address,
        memo: ready.payTo!.memo,
        memoType: ready.payTo!.memoType,
        sent: ready.amountIn!,
      },
      payerBefore,
      payerAfter: await balances(account),
      // The provider's page link carries a session token, so it is left out.
      facts: { reportedByProvider: { ...done, detailsUrl: null } },
    };
  },

  async investment() {
    const tesouro = network.assets.find(({ code }) => code === "TESOURO")!.id;
    const faucet = await loadAccount(network, keys.faucet.publicKey());
    if (balanceOf(faucet!, toSdkAsset(tesouro)) < 5) {
      await buyInvestment(keys.faucet, tesouro, "5.2");
    }
    const run = await sellInvestment("treasury", "TESOURO");
    return {
      ...run,
      claim:
        "SANDBOX ASSET: a customer pays partly by selling some of a tokenized treasury, issued by Etherfuse's own sandbox, and keeps the rest.",
      facts: {
        ...run.facts,
        investmentSource: "Bought on testnet's public market. Test money, backed by nothing.",
      },
    };
  },

  async shares() {
    const run = await sellInvestment("shares", "SHARE");
    const share = network.assets.find(({ code }) => code === "SHARE")!.id;
    const held = await quotePayment(network, run.payer, usdc, "5");
    await send(keys.shares, [
      Operation.setTrustLineFlags({
        trustor: run.payer,
        asset: toSdkAsset(share),
        flags: { authorized: false },
      }),
    ]);
    const frozen = await quotePayment(network, run.payer, usdc, "5");
    return {
      ...run,
      claim:
        "STAND-IN ASSET: a customer pays by selling part of a share fund whose issuer approves every holder, and can no longer once the issuer withdraws that approval.",
      passed: run.passed && held.result.ok && !frozen.result.ok,
      facts: {
        ...run.facts,
        canPayWhileApproved: held.result.ok,
        canPayAfterApprovalIsWithdrawn: frozen.result.ok,
        investmentSource: "Issued by Totalis at an invented price. Backed by nothing.",
      },
    };
  },

  async standIn() {
    const run = await sellInvestment("investment", "TBILL");
    return {
      ...run,
      claim:
        "STAND-IN ASSET: the practice wallet does the same with an investment token we issue ourselves, so anyone can try it.",
      facts: {
        ...run.facts,
        investmentSource:
          "Issued by Totalis, quoted at the mainnet price of Etherfuse's USTRY. Backed by nothing.",
      },
    };
  },

  async fromBase() {
    const request = newRequest("Evidence: paid from Base", "1");
    const chain = inboundChain(network, request)!;
    const account = privateKeyToAccount(`0x${evmAccount().key}`);
    const wallet = createWalletClient({
      account,
      chain: baseSepolia,
      transport: http(chain.rpcUrls[0]),
    });
    const included = async (hash: string) => {
      while (!(await inboundIncluded(chain, hash))) await pause(1_500);
    };
    const [quote, funds] = await Promise.all([
      quoteInbound(network, request, chain),
      loadInboundFunds(chain, account.address),
    ]);
    if (funds.allowance < quote.burned) {
      await included(await wallet.sendTransaction(approvalCall(chain, quote)));
    }
    const sent = Date.now();
    const burn = await wallet.sendTransaction(inboundCall(network, request, chain, quote));
    await included(burn);
    const found = await findInbound(chain, request, account.address);

    let progress = await trackInbound(network, request, chain, burn);
    while (progress?.stage === "departed") {
      await pause(1_500);
      progress = await trackInbound(network, request, chain, burn);
    }
    const deliver = async () => {
      const { sequence } = (await loadAccount(network, sponsor))!;
      const payer = { address: sponsor, sequence };
      const delivery = await buildInboundDelivery(network, progress!.message!, payer);
      delivery.sign(keys.sponsor);
      return submitClassic(network, delivery, Number(delivery.timeBounds!.maxTime));
    };
    const { hash } = await deliver();
    const seconds = Math.round((Date.now() - sent) / 1000);
    const again = await deliver().then(
      () => "delivered twice",
      (error: unknown) => (error instanceof TotalisError ? error.code : String(error)),
    );
    const verified = await verifyTransaction(network, request, hash);
    const byItself = await findPayment(network, request);
    return {
      claim:
        "A customer pays with USDC on Base, and the merchant receives the full amount on Stellar, once.",
      passed:
        found === burn &&
        again === "bridge_unavailable" &&
        verified.status === "paid" &&
        verified.receipt.method === "bridge" &&
        byItself.status === "paid" &&
        byItself.receipt.hash === hash,
      request,
      requestId: requestId(request),
      transactions: [
        {
          hash,
          expect: "succeeds",
          note: "mints the USDC on Stellar and pays the merchant",
          payer: sponsor,
          role: "arrives",
        },
      ],
      origin: {
        chain: chain.name,
        hash: burn,
        payer: account.address,
        burned: toDecimal(quote.burned),
      },
      facts: {
        secondsFromBurnToPaid: seconds,
        deliveringItAgain: again,
        receipt: verified.status === "paid" ? verified.receipt : verified,
      },
    };
  },

  async claimAndSpend() {
    const payer = await openWallet("unclaimed");
    const request = newRequest("Evidence: claim and spend");
    const quote = await quotePayment(network, payer.publicKey(), usdc, request.amount, {
      sponsored: true,
    });
    const plan = planOf(quote);
    const payerBefore = await balances(payer.publicKey());
    const transaction = buildPayment(network, request, plan, quote.wallet.payer, { sponsor });
    transaction.sign(payer);
    const { hash } = await submitSponsored(request, transaction);
    const verified = await verifyTransaction(network, request, hash);
    return {
      claim: "Money sent but not yet claimed is claimed and spent with one approval.",
      passed: verified.status === "paid" && plan.claims.length === 1,
      request,
      requestId: requestId(request),
      payer: payer.publicKey(),
      transactions: [{ hash, expect: "succeeds", note: "claim and payment in one transaction" }],
      payerBefore,
      payerAfter: await balances(payer.publicKey()),
      facts: {
        claimed: plan.claims.map(({ id, amount }) => ({ id, amount: toDecimal(amount) })),
        receipt: verified.status === "paid" ? verified.receipt : verified,
      },
    };
  },

  async storefront() {
    const shop = process.env.SHOP_URL!;
    const order = async (print: string) => {
      const { body } = await post(`${shop}/api/orders`, { print });
      return body as unknown as { token: string; reference: string; url: string };
    };
    const [payer, cheap, wanted] = await Promise.all([
      openWallet("split"),
      order("orchard"),
      order("signal"),
    ]);
    const request = decodeRequest(wanted.token);
    const checkout = new URL(wanted.url).origin;
    const sign = async () => {
      const quote = await quotePayment(network, payer.publicKey(), usdc, request.amount, {
        sponsored: true,
      });
      const transaction = buildPayment(network, request, planOf(quote), quote.wallet.payer, {
        sponsor,
      });
      transaction.sign(payer);
      return transaction.toXDR();
    };
    const payerBefore = await balances(payer.publicKey());
    const transaction = await sign();
    const paid = await post(`${checkout}/api/submit`, { request: wanted.token, transaction });
    const hash = String(paid.body.hash);
    const again = await post(`${checkout}/api/submit`, { request: wanted.token, transaction });
    const confirmed = await post(`${shop}/api/orders/confirm`, {
      token: wanted.token,
      reference: wanted.reference,
      hash,
    });
    const swapped = await post(`${shop}/api/orders/confirm`, {
      token: cheap.token,
      reference: wanted.reference,
      hash,
    });
    const codeOf = ({ body }: { body: Answer }) =>
      typeof body.error === "object" ? body.error.code : body.error;
    return {
      claim: "A separate shop sells a print, confirms it on its own server and resists cheating.",
      passed:
        confirmed.body.status === "paid" &&
        codeOf(again) === "already_paid" &&
        swapped.status === 422,
      request,
      requestId: requestId(request),
      payer: payer.publicKey(),
      transactions: [{ hash, expect: "succeeds", note: "bought through the example storefront" }],
      payerBefore,
      payerAfter: await balances(payer.publicKey()),
      facts: {
        order: wanted.reference,
        shopSays: confirmed.body,
        payingTwice: codeOf(again),
        usingACheaperOrdersToken: codeOf(swapped),
      },
    };
  },
};

const wanted = process.argv.slice(2);
/** Run by name only: they need a shop, a sold-out test asset, or gas on Base Sepolia. */
const onRequest = new Set([
  "investment",
  "fromBase",
  ...(process.env.SHOP_URL ? [] : ["storefront"]),
]);
const all = Object.keys(scenarios).filter((name) => !onRequest.has(name));
const chosen = wanted.length ? wanted : all;
const results = await Promise.all(
  chosen.map(async (scenario): Promise<Evidence> => {
    const run = scenarios[scenario];
    if (!run) throw new Error(`Unknown scenario ${scenario}`);
    const ranAt = new Date().toISOString();
    try {
      const evidence = { scenario, ranAt, ...(await run()) };
      console.log(`${evidence.passed ? "PASS" : "FAIL"}  ${scenario.padEnd(14)} ${evidence.claim}`);
      if (!evidence.passed) console.log(JSON.stringify(evidence.facts, null, 2));
      return evidence;
    } catch (error) {
      console.log(`FAIL  ${scenario.padEnd(14)} ${String(error)}`);
      return {
        scenario,
        ranAt,
        claim: "",
        passed: false,
        transactions: [],
        facts: { error: String(error) },
      };
    }
  }),
);

const previous: Evidence[] = existsSync(OUTPUT)
  ? (JSON.parse(readFileSync(OUTPUT, "utf8")) as { evidence: Evidence[] }).evidence
  : [];
const kept = previous.filter(({ scenario }) => !chosen.includes(scenario));
const order = Object.keys(scenarios);
writeFileSync(
  OUTPUT,
  `${JSON.stringify(
    {
      network: "testnet",
      settlementContract: network.settlementContract,
      merchant,
      sponsor: keys.sponsor.publicKey(),
      evidence: [...kept, ...results].sort(
        (a, b) => order.indexOf(a.scenario) - order.indexOf(b.scenario),
      ),
    },
    null,
    2,
  )}\n`,
);
writeReport();
if (results.some(({ passed }) => !passed)) process.exitCode = 1;

/**
 * Runs every claim Totalis makes against the live testnet ledger and records what happened.
 *
 *   pnpm evidence            all scenarios
 *   pnpm evidence combined   one scenario
 *
 * The storefront scenario buys from the example shop over HTTP, so it needs both apps running:
 *
 *   SHOP_URL=http://localhost:3001 pnpm evidence storefront
 *
 * Balances are read from Horizon before and after each run. `pnpm evidence:verify` later re-reads
 * every recorded transaction without using any of this code's conclusions.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Keypair, Operation, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import {
  assetCode,
  buildCreditPayment,
  buildPayment,
  createRequest,
  decodeRequest,
  findPayment,
  inspectPayment,
  loadAccount,
  parseAmount,
  planCredit,
  purchasingPower,
  quotePayment,
  requestId,
  submitClassic,
  toDecimal,
  toSdkAsset,
  TotalisError,
  verifyTransaction,
  type PaymentPlan,
  type PaymentRequest,
  type Quote,
} from "@totalis/core";
import { loadCreditMarket } from "@totalis/core/credit-market";
import { buildDemoGrant, type DemoProfile } from "../../apps/web/server/demo-wallet";
import { loadKeys, network, send } from "../testnet/accounts";
import { writeReport } from "./report";

const OUTPUT = new URL("../../docs/evidence/testnet.json", import.meta.url);
const keys = loadKeys();
const usdc = network.assets[1]!.id;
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
  transactions: { hash: string; expect: "succeeds" | "fails"; note: string }[];
  payerBefore?: Balances;
  payerAfter?: Balances;
  facts: Record<string, unknown>;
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

const newRequest = (title: string, amount = "10") =>
  createRequest({ network: "testnet", to: merchant, asset: usdc, amount, title });

const planOf = (quote: Quote): PaymentPlan => {
  if (!quote.result.ok) throw new Error("The wallet cannot cover this payment");
  return quote.result.plan;
};

async function submitSponsored(request: PaymentRequest, transaction: Transaction) {
  const checked = inspectPayment(network, request, transaction.toXDR());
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

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

const scenarios: Record<string, () => Promise<Omit<Evidence, "scenario" | "ranAt">>> = {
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
    const transaction = buildPayment(network, request, planOf(quote), quote.wallet.payer);
    transaction.sign(payer);
    const { hash } = await submitClassic(
      network,
      transaction,
      Number(transaction.timeBounds!.maxTime),
    );
    const verified = await verifyTransaction(network, request, hash);
    const noSingle = Object.values(alone).every((value) => parseAmount(value) < quote.amount);
    return {
      claim: "A payment that no single balance can fund completes by combining balances.",
      passed: verified.status === "paid" && noSingle && planOf(quote).legs.length > 1,
      request,
      requestId: requestId(request),
      payer: payer.publicKey(),
      transactions: [{ hash, expect: "succeeds", note: "paid and submitted by the customer" }],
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
    const transaction = buildPayment(network, request, broken, quote.wallet.payer);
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
    const transaction = buildPayment(network, request, planOf(quote), quote.wallet.payer, past);
    transaction.sign(payer);
    const payerBefore = await balances(payer.publicKey());
    let ours = "";
    try {
      inspectPayment(network, request, transaction.toXDR());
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
    const transaction = buildPayment(network, request, planOf(ready), ready.wallet.payer);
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
    const payer = await openWallet("invest");
    const request = newRequest("Evidence: collateral-backed payment");
    const pool = network.lendingPools[0]!;
    const quote = await quotePayment(network, payer.publicKey(), usdc, request.amount, {
      sponsored: true,
    });
    const market = await loadCreditMarket(network, pool, payer.publicKey(), usdc);
    const credit = planCredit(market, quote.sources, usdc, quote.amount);
    if (!credit.ok) throw new Error(credit.reason);
    const payerBefore = await balances(payer.publicKey());
    const transaction = await buildCreditPayment(network, request, credit.plan, quote.wallet.payer);
    transaction.sign(payer);
    const { hash } = await submitSponsored(request, transaction);
    const verified = await verifyTransaction(network, request, hash);
    const position = (await loadCreditMarket(network, pool, payer.publicKey(), usdc)).position;

    let duplicate = "accepted";
    try {
      const again = await quotePayment(network, payer.publicKey(), usdc, request.amount);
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
    const payer = await openWallet("invest");
    const request = newRequest("Evidence: failed credit payment");
    const pool = network.lendingPools[0]!;
    const quote = await quotePayment(network, payer.publicKey(), usdc, request.amount, {
      sponsored: true,
    });
    const market = await loadCreditMarket(network, pool, payer.publicKey(), usdc);
    const credit = planCredit(market, quote.sources, usdc, quote.amount);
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
        asset: toSdkAsset(usdc),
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
    const position = (await loadCreditMarket(network, pool, payer.publicKey(), usdc)).position;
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

  async claimAndSpend() {
    const payer = await openWallet("unclaimed");
    const request = newRequest("Evidence: claim and spend");
    const quote = await quotePayment(network, payer.publicKey(), usdc, request.amount, {
      sponsored: true,
    });
    const plan = planOf(quote);
    const payerBefore = await balances(payer.publicKey());
    const transaction = buildPayment(network, request, plan, quote.wallet.payer);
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
      const transaction = buildPayment(network, request, planOf(quote), quote.wallet.payer);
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
const all = Object.keys(scenarios).filter((name) => name !== "storefront" || process.env.SHOP_URL);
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

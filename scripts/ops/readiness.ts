/**
 * Says whether a mainnet pilot payment would work, and what is missing. It reads and calculates.
 * It never signs with a customer's key and never sends anything.
 *
 *   pnpm mainnet:check <payer G… or 0x…> <merchant G…> [amount, 1 USDC unless given]
 *
 * An 0x… payer pays from Base.
 */
import {
  buildPayment,
  createRequest,
  findReceiverProblem,
  formatAmount,
  getJson,
  inspectPayment,
  loadAccount,
  loadInboundFunds,
  loadSponsorState,
  NETWORKS,
  ONE,
  parseAmount,
  quoteInbound,
  quotePayment,
  TotalisError,
  type EvmAddress,
} from "@totalis/core";
import { sponsorKey } from "./keys";

const network = NETWORKS.mainnet;
const SITE = process.env.TOTALIS_CHECKOUT_URL ?? "https://totalis-checkout.vercel.app";
/** Kept in step with the server's own limits in apps/web/server/config.ts. */
const FLOOR = 5n * ONE;
const PER_PAYMENT = (ONE * 3n) / 2n;
const WANTED_PAYMENTS = 5n;
const OUR_BASE_FEE = 10_000;

const [payer, merchant, amount = "1"] = process.argv.slice(2);
if (!payer || !merchant) {
  console.error("Usage: pnpm mainnet:check <payer G… or 0x…> <merchant G…> [amount]");
  process.exit(1);
}

const fromBase = payer.startsWith("0x");
let missing = 0;
const say = (ok: boolean, text: string) => {
  if (!ok) missing++;
  console.log(`${ok ? "OK     " : "MISSING"} ${text}`);
};

const sponsor = sponsorKey("mainnet").publicKey();
say(new Set([sponsor, payer, merchant]).size === 3, "three different accounts");

const [horizon, rpc, fees, issuer] = await Promise.all([
  getJson<{ network_passphrase: string }>(network.horizonUrl),
  fetch(network.rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getNetwork" }),
  }).then((response) => response.json() as Promise<{ result?: { passphrase: string } }>),
  getJson<{ last_ledger_base_fee: string; ledger_capacity_usage: string }>(
    `${network.horizonUrl}/fee_stats`,
  ),
  loadAccount(network, network.circleUsdc.split(":")[1]!),
]);
say(
  horizon.network_passphrase === network.passphrase &&
    rpc.result?.passphrase === network.passphrase,
  "both of Stellar's servers are mainnet",
);
say(issuer?.home_domain === "circle.com", `USDC is issued by ${issuer?.home_domain ?? "nobody"}`);
say(
  Number(fees.last_ledger_base_fee) <= OUR_BASE_FEE,
  `network fee ${fees.last_ledger_base_fee} stroops per operation, and we offer up to ${OUR_BASE_FEE}`,
);

const state = await loadSponsorState(network, sponsor).catch((error: unknown) => {
  if (error instanceof TotalisError) return null;
  throw error;
});
if (state) {
  const room = (state.balance - state.lockedReserve - FLOOR) / (PER_PAYMENT + ONE / 100n);
  say(
    room >= WANTED_PAYMENTS,
    `sponsor holds ${formatAmount(state.balance)} XLM, enough for ${room < 0n ? 0 : room} payments`,
  );
  say(state.paused === null, state.paused ? `paused: ${state.paused}` : "payments are not paused");
} else {
  say(false, `sponsor ${sponsor} has no XLM yet. Send it 15 XLM`);
}

const problem = await findReceiverProblem(
  network,
  merchant,
  network.circleUsdc,
  parseAmount(amount),
);
say(problem === null, `merchant can receive USDC${problem ? `: ${problem}` : ""}`);

const chain = network.bridge.chains[0]!;
if (fromBase) {
  const request = createRequest({
    network: "mainnet",
    to: merchant,
    asset: network.circleUsdc,
    amount,
    title: "Readiness check",
  });
  const [{ burned }, funds] = await Promise.all([
    quoteInbound(network, request, chain),
    loadInboundFunds(chain, payer as EvmAddress),
  ]);
  say(
    funds.usdc >= burned,
    `payer needs ${formatAmount(burned)} USDC on ${chain.name} and holds ${formatAmount(funds.usdc)}`,
  );
  say(funds.gas > 0n, `payer ${funds.gas > 0n ? "holds" : "needs a little"} ETH for gas`);
} else {
  try {
    const quote = await quotePayment(network, payer, network.circleUsdc, amount, {
      sponsored: true,
    });
    if (!quote.result.ok) {
      say(false, `payer covers ${amount} USDC: it can reach ${formatAmount(quote.reachable)}`);
    } else {
      const { plan } = quote.result;
      const from = plan.legs
        .map(({ asset, expected }) => `${formatAmount(expected)} ${asset.split(":")[0]}`)
        .join(" + ");
      const request = createRequest({
        network: "mainnet",
        to: merchant,
        asset: network.circleUsdc,
        amount,
        title: "Readiness check",
      });
      const transaction = buildPayment(network, request, plan, quote.wallet.payer, { sponsor });
      inspectPayment(network, request, transaction.toXDR(), { sponsor });
      say(
        parseAmount(request.amount) === plan.legs.reduce((sum, leg) => sum + leg.delivers, 0n),
        `payer covers ${amount} USDC from ${from}. Built and checked, not signed, not sent`,
      );
    }
  } catch (error) {
    say(false, `payer covers ${amount} USDC: ${(error as Error).message}`);
  }
}

interface Service {
  closed: string | null;
  sponsor: string | null;
  pilot: { maximum: string } | null;
  invited?: boolean;
  missing?: string[];
  base: { closed: string | null; maximum: string | null };
}
const site = await getJson<Service>(
  `${SITE}/api/service?network=mainnet&account=${merchant}&account=${payer}`,
);
const closed = fromBase ? site.base.closed : site.closed;
const maximum = Number(fromBase ? site.base.maximum : site.pilot?.maximum);
const where = SITE.replace(/^https?:\/\//, "");
say(
  closed === null,
  `${where} is ${closed === null ? `open, up to ${maximum} USDC` : `closed: ${closed}`}`,
);
for (const name of site.missing ?? []) say(false, `${name} is not set on that server`);
if (closed === null) {
  if (site.sponsor) say(site.sponsor === sponsor, "that server uses this sponsor");
  say(site.invited === true, "both accounts are invited");
  say(Number(amount) <= maximum, `${amount} USDC is within the limit`);
}
console.log(missing ? `\n${missing} still missing.` : "\nReady for a payment you approve.");
process.exitCode = missing ? 1 : 0;

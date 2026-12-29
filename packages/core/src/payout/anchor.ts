import {
  Account,
  Memo,
  Operation,
  StellarToml,
  TransactionBuilder,
  WebAuth,
  type Transaction,
} from "@stellar/stellar-sdk";
import { parseAmount, type Stroops } from "../amounts";
import { assetCode, assetIssuer, NATIVE, toSdkAsset, type AssetId } from "../assets/asset";
import { TotalisError } from "../errors";
import { getJson } from "../http";
import { NETWORKS, type NetworkConfig } from "../network";
import type { Payer } from "../execution/build";

/**
 * A company that takes a Stellar asset and pays a bank account. It does its own identity checks,
 * on its own pages. Totalis never sees the documents or the bank details.
 */
export interface PayoutProvider {
  id: string;
  name: string;
  /** Its details are read from https://<domain>/.well-known/stellar.toml every time. */
  domain: string;
  network: NetworkConfig["name"];
  asset: AssetId;
  currencies: readonly string[];
  /** Where its asset can be bought with USDC. Absent when it takes USDC itself. */
  hubs?: readonly AssetId[];
  /** True when it moves no real money. Shown wherever a payout is shown. */
  sandbox: boolean;
}

export const PAYOUT_PROVIDERS: readonly PayoutProvider[] = [
  {
    id: "sdf-test",
    name: "Stellar test anchor",
    domain: "testanchor.stellar.org",
    network: "testnet",
    asset: "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    currencies: ["USD", "CAD"],
    sandbox: true,
  },
  {
    id: "link",
    name: "LINK",
    domain: "ngnc.online",
    network: "mainnet",
    asset: "NGNC:GASBV6W7GGED66MXEVC7YZHTWWYMSVYEY35USF2HJZBLABLYIFQGXZY6",
    currencies: ["NGN"],
    hubs: [
      NATIVE,
      NETWORKS.mainnet.circleUsdc,
      "AQUA:GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA",
      "yXLM:GARDNV3Q7YGT4AKSDF25LT32YSCCW4EV22Y2TV3I2PU2MMXJTEDL5T55",
    ],
    sandbox: false,
  },
];

export interface Anchor {
  provider: PayoutProvider;
  signingKey: string;
  authUrl: string;
  transferUrl: string;
  open: boolean;
  minimum: Stroops | null;
  maximum: Stroops | null;
}

/**
 * incomplete   the provider still needs the merchant's details
 * ready        the provider has said where to send the money, and how much
 * processing   the money was sent, the bank payment is under way
 * completed    the provider says the bank payment is done
 * returned     the provider sent the money back
 * failed       it will not go any further without the provider's help
 */
export type CashOutStage =
  | "incomplete"
  | "ready"
  | "processing"
  | "completed"
  | "returned"
  | "failed";

export interface CashOut {
  id: string;
  stage: CashOutStage;
  /** The provider's own word for it, for support. */
  status: string;
  startedAt: string;
  completedAt: string | null;
  amountIn: string | null;
  fee: string | null;
  /** What the bank account receives, in `amountOutAsset`. */
  amountOut: string | null;
  amountOutAsset: string | null;
  payTo: { address: string; memo: string; memoType: string } | null;
  /** The provider's page about this cash out. */
  detailsUrl: string | null;
  message: string | null;
  /** The Stellar payment the provider matched to it. */
  matchedPayment: string | null;
}

const unavailable = (message: string, cause?: unknown) =>
  new TotalisError("payout_unavailable", message, { cause });

const amountOf = (value: unknown): Stroops | null =>
  typeof value === "number" && value >= 0 ? BigInt(Math.round(value * 1e7)) : null;

export async function loadAnchor(
  network: NetworkConfig,
  provider: PayoutProvider,
): Promise<Anchor> {
  if (provider.network !== network.name) {
    throw unavailable(`${provider.name} does not pay out on ${network.name}.`);
  }
  try {
    const toml = await StellarToml.Resolver.resolve(provider.domain, { timeout: 10_000 });
    const { SIGNING_KEY, WEB_AUTH_ENDPOINT, TRANSFER_SERVER_SEP0024, NETWORK_PASSPHRASE } = toml;
    const urls = [WEB_AUTH_ENDPOINT, TRANSFER_SERVER_SEP0024];
    const [code, issuer] = [assetCode(provider.asset), assetIssuer(provider.asset)];
    const listed = toml.CURRENCIES?.some((item) => item.code === code && item.issuer === issuer);
    if (
      NETWORK_PASSPHRASE !== network.passphrase ||
      !SIGNING_KEY ||
      !listed ||
      urls.some((url) => !url?.startsWith("https://"))
    ) {
      throw new Error("Its published details do not match ours");
    }
    const info = await getJson<{
      withdraw?: Record<string, { enabled?: boolean; min_amount?: number; max_amount?: number }>;
    }>(`${TRANSFER_SERVER_SEP0024}/info`);
    const terms = info.withdraw?.[code];
    return {
      provider,
      signingKey: SIGNING_KEY,
      authUrl: WEB_AUTH_ENDPOINT!,
      transferUrl: TRANSFER_SERVER_SEP0024!,
      open: terms?.enabled === true,
      minimum: amountOf(terms?.min_amount),
      maximum: amountOf(terms?.max_amount),
    };
  } catch (cause) {
    throw unavailable(`${provider.name} is not answering right now.`, cause);
  }
}

async function call<T>(anchor: Anchor, url: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  } catch (cause) {
    throw unavailable(`${anchor.provider.name} is not answering right now.`, cause);
  }
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !body) {
    const reason = typeof body?.error === "string" ? body.error.slice(0, 160) : "";
    throw unavailable(`${anchor.provider.name} refused the request${reason && `: ${reason}`}.`);
  }
  return body;
}

/**
 * Proves to the provider that the merchant controls the account, by signing a challenge that can
 * never be submitted to the network. Its sender, account and domain are checked before it is
 * shown to the wallet, so a hostile provider cannot pass off a payment as a sign-in.
 */
export async function signInToAnchor(
  network: NetworkConfig,
  anchor: Anchor,
  account: string,
  sign: (envelope: string) => Promise<string>,
): Promise<string> {
  const { domain } = anchor.provider;
  const query = new URLSearchParams({ account, home_domain: domain });
  const { transaction } = await call<{ transaction: string }>(
    anchor,
    `${anchor.authUrl}?${query}`,
    {},
  );
  let subject: string;
  try {
    subject = WebAuth.readChallengeTx(
      transaction,
      anchor.signingKey,
      network.passphrase,
      domain,
      new URL(anchor.authUrl).host,
    ).clientAccountID;
  } catch (cause) {
    throw unavailable(`${anchor.provider.name} sent a sign-in we do not trust.`, cause);
  }
  if (subject !== account) throw unavailable(`${anchor.provider.name} named another account.`);
  const { token } = await call<{ token: string }>(anchor, anchor.authUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ transaction: await sign(transaction) }),
  });
  return token;
}

/** Opens a cash out. The merchant enters their details at `url`, on the provider's own site. */
export async function startCashOut(
  anchor: Anchor,
  token: string,
  account: string,
  amount: Stroops,
): Promise<{ id: string; url: string }> {
  const { asset } = anchor.provider;
  if (
    !anchor.open ||
    (anchor.minimum !== null && amount < anchor.minimum) ||
    (anchor.maximum !== null && amount > anchor.maximum)
  ) {
    throw unavailable(`${anchor.provider.name} does not accept this amount.`);
  }
  const started = await call<{ id: string; url: string }>(
    anchor,
    `${anchor.transferUrl}/transactions/withdraw/interactive`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        asset_code: assetCode(asset),
        asset_issuer: assetIssuer(asset),
        amount: String(Number(amount) / 1e7),
        account,
        lang: "en",
      }),
    },
  );
  if (!started.url?.startsWith("https://")) throw unavailable("The provider sent an unsafe link.");
  return { id: started.id, url: started.url };
}

interface Sep24Transaction {
  id: string;
  kind: string;
  status: string;
  started_at: string;
  completed_at?: string;
  amount_in?: string;
  amount_in_asset?: string;
  amount_fee?: string;
  fee_details?: { total: string };
  amount_out?: string;
  amount_out_asset?: string;
  withdraw_anchor_account?: string;
  withdraw_memo?: string;
  withdraw_memo_type?: string;
  more_info_url?: string;
  message?: string;
  stellar_transaction_id?: string;
}

const STAGES: Record<string, CashOutStage> = {
  incomplete: "incomplete",
  pending_user: "incomplete",
  pending_customer_info_update: "incomplete",
  pending_transaction_info_update: "incomplete",
  pending_user_transfer_start: "ready",
  pending_user_transfer_complete: "processing",
  pending_anchor: "processing",
  pending_stellar: "processing",
  pending_external: "processing",
  pending_trust: "processing",
  on_hold: "processing",
  completed: "completed",
  refunded: "returned",
};

export function readCashOut(raw: Sep24Transaction): CashOut {
  const ready = raw.withdraw_anchor_account && raw.withdraw_memo && raw.withdraw_memo_type;
  const stage = STAGES[raw.status] ?? "failed";
  return {
    id: raw.id,
    stage: stage === "ready" && !ready ? "incomplete" : stage,
    status: raw.status,
    startedAt: raw.started_at,
    completedAt: raw.completed_at ?? null,
    amountIn: raw.amount_in ?? null,
    fee: raw.fee_details?.total ?? raw.amount_fee ?? null,
    amountOut: raw.amount_out ?? null,
    amountOutAsset: raw.amount_out_asset ?? null,
    payTo: ready
      ? {
          address: raw.withdraw_anchor_account!,
          memo: raw.withdraw_memo!,
          memoType: raw.withdraw_memo_type!,
        }
      : null,
    detailsUrl: raw.more_info_url?.startsWith("https://") ? raw.more_info_url : null,
    message: raw.message ?? null,
    matchedPayment: raw.stellar_transaction_id || null,
  };
}

const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });

export async function loadCashOut(anchor: Anchor, token: string, id: string): Promise<CashOut> {
  const { transaction } = await call<{ transaction: Sep24Transaction }>(
    anchor,
    `${anchor.transferUrl}/transaction?id=${encodeURIComponent(id)}`,
    bearer(token),
  );
  return readCashOut(transaction);
}

/** Cash outs this account has already started here, newest first. */
export async function listCashOuts(anchor: Anchor, token: string): Promise<CashOut[]> {
  const code = assetCode(anchor.provider.asset);
  const { transactions } = await call<{ transactions: Sep24Transaction[] }>(
    anchor,
    `${anchor.transferUrl}/transactions?asset_code=${code}&kind=withdrawal&limit=10`,
    bearer(token),
  );
  return transactions.map(readCashOut);
}

/**
 * The payment that funds a cash out. The memo is what ties the money to the merchant's bank
 * details, so without a usable one nothing is built.
 */
export function buildCashOutPayment(
  network: NetworkConfig,
  anchor: Anchor,
  cashOut: CashOut,
  payer: Payer,
  approved: Stroops,
): Transaction {
  const { payTo, amountIn, stage } = cashOut;
  if (stage !== "ready" || !payTo || !amountIn) {
    throw unavailable("The provider has not said where to send the money yet.");
  }
  if (parseAmount(amountIn) !== approved) {
    throw unavailable("The provider changed the amount. Check it before sending.");
  }
  const SEND_WINDOW_SECONDS = 180;
  return new TransactionBuilder(new Account(payer.address, payer.sequence), {
    fee: "10000",
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime: Math.floor(Date.now() / 1000) + SEND_WINDOW_SECONDS },
    memo: readMemo(payTo),
  })
    .addOperation(
      Operation.payment({
        destination: payTo.address,
        asset: toSdkAsset(anchor.provider.asset),
        amount: amountIn,
      }),
    )
    .build();
}

function readMemo({ memo, memoType }: NonNullable<CashOut["payTo"]>): Memo {
  switch (memoType) {
    case "id":
      return Memo.id(memo);
    case "text":
      return Memo.text(memo);
    case "hash":
      return Memo.hash(Buffer.from(memo, "base64"));
    default:
      throw unavailable("The provider asked for a memo we do not understand.");
  }
}

/**
 * Looks for a payment this account already made for this cash out. Asked before sending, because
 * a provider can take minutes to notice the money and sending it twice cannot be undone here.
 */
export async function findCashOutPayment(
  network: NetworkConfig,
  anchor: Anchor,
  cashOut: CashOut,
  account: string,
): Promise<string | null> {
  const { payTo } = cashOut;
  if (!payTo) return cashOut.matchedPayment;
  const page = await getJson<{
    _embedded: {
      records: {
        type: string;
        from?: string;
        to?: string;
        asset_code?: string;
        asset_issuer?: string;
        transaction_hash: string;
        transaction?: { memo_type: string; memo?: string };
      }[];
    };
  }>(`${network.horizonUrl}/accounts/${account}/payments?order=desc&limit=100&join=transactions`);
  const found = page._embedded.records.find(
    (item) =>
      item.type === "payment" &&
      item.from === account &&
      item.to === payTo.address &&
      item.asset_code === assetCode(anchor.provider.asset) &&
      item.asset_issuer === assetIssuer(anchor.provider.asset) &&
      item.transaction?.memo_type === payTo.memoType &&
      item.transaction.memo === payTo.memo,
  );
  return found?.transaction_hash ?? cashOut.matchedPayment;
}

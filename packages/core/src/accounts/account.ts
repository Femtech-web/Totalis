import { maximum, ONE, parseAmount, type Stroops } from "../amounts";
import { NATIVE, type AssetId } from "../assets/asset";
import { findAsset, type SupportedAsset } from "../assets/registry";
import { TotalisError } from "../errors";
import { getJson, HttpError } from "../http";
import type { NetworkConfig } from "../network";

export const BASE_RESERVE: Stroops = ONE / 2n;

export interface HorizonBalance {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  balance: string;
  limit?: string;
  buying_liabilities?: string;
  selling_liabilities?: string;
  is_authorized?: boolean;
}

export interface HorizonAccount {
  id: string;
  sequence: string;
  subentry_count: number;
  num_sponsoring?: number;
  num_sponsored?: number;
  home_domain?: string;
  data?: Record<string, string>;
  balances: HorizonBalance[];
}

export interface Holding {
  asset: SupportedAsset;
  balance: Stroops;
  /** What the ledger would let the account send right now. */
  spendable: Stroops;
  /** XLM the network requires the account to keep. */
  reserved: Stroops;
  /** Already committed to the account's open offers. */
  committed: Stroops;
  authorized: boolean;
}

export async function loadAccount(
  network: NetworkConfig,
  address: string,
): Promise<HorizonAccount | null> {
  try {
    return await getJson<HorizonAccount>(`${network.horizonUrl}/accounts/${address}`);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
}

export function minimumBalance(account: HorizonAccount): Stroops {
  const entries =
    2 + account.subentry_count + (account.num_sponsoring ?? 0) - (account.num_sponsored ?? 0);
  return BigInt(entries) * BASE_RESERVE;
}

function balanceId(balance: HorizonBalance): AssetId | null {
  if (balance.asset_type === NATIVE) return NATIVE;
  return balance.asset_code ? `${balance.asset_code}:${balance.asset_issuer}` : null;
}

/** Supported holdings only. Unknown issuers, pool shares and lookalike codes are ignored. */
export function readHoldings(
  account: HorizonAccount,
  assets: readonly SupportedAsset[],
): Holding[] {
  const holdings: Holding[] = [];
  for (const line of account.balances) {
    const id = balanceId(line);
    const asset = id ? findAsset(assets, id) : undefined;
    if (!asset) continue;
    const balance = parseAmount(line.balance);
    const committed = parseAmount(line.selling_liabilities ?? "0");
    const reserved = asset.id === NATIVE ? minimumBalance(account) : 0n;
    const authorized = asset.id === NATIVE || line.is_authorized !== false;
    holdings.push({
      asset,
      balance,
      reserved,
      committed,
      authorized,
      spendable: authorized ? maximum(balance - reserved - committed, 0n) : 0n,
    });
  }
  return holdings;
}

/** Holdings the reader above leaves out, so a screen can say that it did. */
export function countUnlisted(account: HorizonAccount, assets: readonly SupportedAsset[]): number {
  return account.balances.filter((line) => {
    const id = balanceId(line);
    return id !== null && parseAmount(line.balance) > 0n && !findAsset(assets, id);
  }).length;
}

/**
 * no_account     nobody has opened it on this network
 * needs_memo     a shared deposit address, whose memo we would overwrite with the request id
 * no_trustline   it has not agreed to hold the asset yet, which its owner can do at any time
 * frozen         the issuer has not approved it, or has withdrawn approval
 * full           the amount would pass the limit its owner set
 */
export type ReceiverProblem = "no_account" | "needs_memo" | "no_trustline" | "frozen" | "full";

const RECEIVER_PROBLEMS: Record<ReceiverProblem, string> = {
  no_account: "The merchant's account does not exist on this network.",
  needs_memo: "The merchant's address is a shared deposit address that needs its own memo.",
  no_trustline: "The merchant's account is not set up to receive this asset.",
  frozen: "The merchant's account is not allowed to hold this asset.",
  full: "The merchant's account cannot accept this amount right now.",
};

/** Whether an account could be paid this amount right now. Null when it can. */
export async function findReceiverProblem(
  network: NetworkConfig,
  merchant: string,
  asset: AssetId,
  amount: Stroops,
): Promise<ReceiverProblem | null> {
  const account = await loadAccount(network, merchant);
  if (!account) return "no_account";
  if (account.data?.["config.memo_required"]) return "needs_memo";
  if (asset === NATIVE) return null;
  const line = account.balances.find((balance) => balanceId(balance) === asset);
  if (!line) return "no_trustline";
  if (line.is_authorized === false) return "frozen";
  const room =
    parseAmount(line.limit ?? "0") -
    parseAmount(line.balance) -
    parseAmount(line.buying_liabilities ?? "0");
  return room < amount ? "full" : null;
}

/** Confirms the merchant can be paid before the customer is asked for anything. */
export async function assertCanReceive(
  network: NetworkConfig,
  merchant: string,
  asset: AssetId,
  amount: Stroops,
): Promise<void> {
  const problem = await findReceiverProblem(network, merchant, asset, amount);
  if (problem) throw new TotalisError("merchant_cannot_receive", RECEIVER_PROBLEMS[problem]);
}

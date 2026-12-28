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

/**
 * Confirms the merchant can be paid before the customer is asked for anything. An account that
 * requires a memo is refused, because the memo field carries the request id.
 */
export async function assertCanReceive(
  network: NetworkConfig,
  merchant: string,
  asset: AssetId,
  amount: Stroops,
): Promise<HorizonAccount> {
  const account = await loadAccount(network, merchant);
  if (!account) {
    throw new TotalisError(
      "merchant_cannot_receive",
      "The merchant's account does not exist on this network.",
    );
  }
  if (account.data?.["config.memo_required"]) {
    throw new TotalisError(
      "merchant_cannot_receive",
      "The merchant's address is a shared deposit address that needs its own memo.",
    );
  }
  if (asset === NATIVE) return account;
  const line = account.balances.find((balance) => balanceId(balance) === asset);
  if (!line) {
    throw new TotalisError(
      "merchant_cannot_receive",
      "The merchant's account is not set up to receive this asset.",
    );
  }
  const room =
    parseAmount(line.limit ?? "0") -
    parseAmount(line.balance) -
    parseAmount(line.buying_liabilities ?? "0");
  if (line.is_authorized === false || room < amount) {
    throw new TotalisError(
      "merchant_cannot_receive",
      "The merchant's account cannot accept this amount right now.",
    );
  }
  return account;
}

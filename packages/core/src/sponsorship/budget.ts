import { parseAmount, type Stroops } from "../amounts";
import { TotalisError } from "../errors";
import { BASE_RESERVE, type HorizonAccount } from "../accounts/account";
import { NATIVE } from "../assets/asset";
import { getJson, HttpError } from "../http";
import type { NetworkConfig } from "../network";

const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE = 200;
const MAX_PAGES = 10;
/** Setting this data entry on the sponsor account stops new payments at once, without a deploy. */
export const PAUSE_ENTRY = "totalis.paused";

export interface SponsorLimits {
  /** Fees the sponsor may pay in any 24 hours. */
  dailyFees: Stroops;
  /** Payments one account may have sponsored in any 24 hours. */
  dailyPerPayer: number;
  /** XLM the sponsor may have locked in once-only accounts at a time. */
  lockedReserve: Stroops;
  /** XLM the sponsor never goes below. */
  floor: Stroops;
}

export interface SponsorState {
  /** Why payments are paused, or null. */
  paused: string | null;
  balance: Stroops;
  lockedReserve: Stroops;
  feesToday: Stroops;
  perPayer: ReadonlyMap<string, number>;
}

interface SponsoredTransaction {
  source_account: string;
  fee_account: string;
  fee_charged: string;
  created_at: string;
}

/**
 * Reads the sponsor's spending from the ledger itself. Limits kept in memory reset whenever a
 * server restarts and differ between servers. The ledger does neither.
 */
export async function loadSponsorState(
  network: Pick<NetworkConfig, "horizonUrl">,
  sponsor: string,
  now = Date.now(),
): Promise<SponsorState> {
  const [account, transactions] = await Promise.all([
    getJson<HorizonAccount & { data_attr?: Record<string, string> }>(
      `${network.horizonUrl}/accounts/${sponsor}`,
    ),
    recentTransactions(network, sponsor, now - DAY_MS),
  ]).catch((error: unknown) => {
    // Both answer 404 when the account does not exist, in either order.
    if (!(error instanceof HttpError) || error.status !== 404) throw error;
    throw new TotalisError("sponsorship_denied", "The account that pays network fees is empty.");
  });
  const note = account.data?.[PAUSE_ENTRY];
  const perPayer = new Map<string, number>();
  let feesToday = 0n;
  for (const { source_account, fee_account, fee_charged } of transactions) {
    if (fee_account !== sponsor) continue;
    feesToday += BigInt(fee_charged);
    if (source_account !== sponsor) {
      perPayer.set(source_account, (perPayer.get(source_account) ?? 0) + 1);
    }
  }
  const native = account.balances.find(({ asset_type }) => asset_type === NATIVE);
  return {
    paused: note === undefined ? null : atob(note) || "Payments are paused.",
    balance: parseAmount(native?.balance ?? "0"),
    lockedReserve: BigInt(account.num_sponsoring ?? 0) * BASE_RESERVE,
    feesToday,
    perPayer,
  };
}

async function recentTransactions(
  network: Pick<NetworkConfig, "horizonUrl">,
  sponsor: string,
  since: number,
): Promise<SponsoredTransaction[]> {
  const recent: SponsoredTransaction[] = [];
  let url: string | undefined =
    `${network.horizonUrl}/accounts/${sponsor}/transactions?order=desc&limit=${PAGE}&include_failed=true`;
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const result: {
      _embedded: { records: SponsoredTransaction[] };
      _links: { next?: { href: string } };
    } = await getJson(url);
    const { records } = result._embedded;
    recent.push(...records.filter(({ created_at }) => Date.parse(created_at) >= since));
    const oldest = records.at(-1);
    if (records.length < PAGE || !oldest || Date.parse(oldest.created_at) < since) return recent;
    url = result._links.next?.href;
  }
  // More activity than we can count is treated as a spent budget, never as room to spare.
  throw new TotalisError("sponsorship_denied", "Too many payments today. Try again tomorrow.");
}

export function assertWithinBudget(
  state: SponsorState,
  limits: SponsorLimits,
  payer: string,
  fee: Stroops,
): void {
  if (state.paused !== null) throw new TotalisError("payments_paused", state.paused);
  if ((state.perPayer.get(payer) ?? 0) >= limits.dailyPerPayer) {
    throw new TotalisError(
      "sponsorship_denied",
      "This wallet has reached today's limit. Try again tomorrow.",
    );
  }
  if (
    state.feesToday + fee > limits.dailyFees ||
    state.lockedReserve > limits.lockedReserve ||
    state.balance - state.lockedReserve - fee < limits.floor
  ) {
    throw new TotalisError(
      "sponsorship_denied",
      "Payments have reached today's limit. Try again tomorrow. You were not charged.",
    );
  }
}

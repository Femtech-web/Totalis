import { parseAmount, type Stroops } from "../amounts";
import { findAsset, type SupportedAsset } from "../assets/registry";
import { getJson } from "../http";
import type { NetworkConfig } from "../network";

export type ClaimPredicate = {
  unconditional?: boolean;
  and?: ClaimPredicate[];
  or?: ClaimPredicate[];
  not?: ClaimPredicate;
  abs_before?: string;
  abs_before_epoch?: string;
  rel_before?: string;
};

export interface Claimable {
  id: string;
  asset: SupportedAsset;
  amount: Stroops;
  /** Claiming needs a trustline the account does not have yet, which locks 0.5 XLM. */
  needsTrustline: boolean;
}

interface HorizonClaimable {
  id: string;
  asset: string;
  amount: string;
  claimants: { destination: string; predicate: ClaimPredicate }[];
}

/**
 * Whether a predicate holds for the whole signing window. Horizon does not expose when a balance
 * was created, so relative conditions cannot be proven and are treated as not claimable.
 */
export function holdsThroughout(predicate: ClaimPredicate, from: number, until: number): boolean {
  return evaluate(predicate, from) === true && evaluate(predicate, until) === true;
}

function evaluate(predicate: ClaimPredicate, at: number): boolean | null {
  if (predicate.unconditional) return true;
  if (predicate.and) {
    const parts = predicate.and.map((part) => evaluate(part, at));
    return parts.includes(null) ? null : parts.every(Boolean);
  }
  if (predicate.or) {
    const parts = predicate.or.map((part) => evaluate(part, at));
    return parts.includes(null) ? null : parts.some(Boolean);
  }
  if (predicate.not) {
    const inner = evaluate(predicate.not, at);
    return inner === null ? null : !inner;
  }
  if (predicate.abs_before_epoch) return at < Number(predicate.abs_before_epoch);
  if (predicate.abs_before) return at < Date.parse(predicate.abs_before) / 1000;
  return null;
}

export async function loadClaimables(
  network: NetworkConfig,
  address: string,
  trusted: ReadonlySet<string>,
  window: { from: number; until: number },
): Promise<Claimable[]> {
  const page = await getJson<{ _embedded: { records: HorizonClaimable[] } }>(
    `${network.horizonUrl}/claimable_balances?claimant=${address}&limit=100`,
  );
  return page._embedded.records.flatMap((record) => {
    const asset = findAsset(network.assets, record.asset);
    const claimant = record.claimants.find(({ destination }) => destination === address);
    if (!asset || !claimant) return [];
    if (!holdsThroughout(claimant.predicate, window.from, window.until)) return [];
    return [
      {
        id: record.id,
        asset,
        amount: parseAmount(record.amount),
        needsTrustline: asset.id !== "native" && !trusted.has(asset.id),
      },
    ];
  });
}

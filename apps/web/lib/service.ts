import { parseAmount, type NetworkName } from "@totalis/core";

/** The most one mainnet payment can ever be, in USDC. Settings can lower it, never raise it. */
export const MAINNET_CEILING = 8;

export interface ServiceStatus {
  network: NetworkName;
  /** Why nobody can pay from a Stellar wallet. Null when they can. */
  closed: string | null;
  /** Co-signs every payment so a request cannot be paid twice. */
  sponsor: string | null;
  pilot: { maximum: string } | null;
  /** Whether every account that was asked about may take part. Always true outside a pilot. */
  invited?: boolean;
  /** Mainnet settings the operator has not made yet, by name. For whoever runs this server. */
  missing?: string[];
  /** Paying from Base, which opens separately. */
  base: { closed: string | null; maximum: string | null };
}

export const NOT_INVITED = "Mainnet payments are open to invited accounts only.";

/** Why this amount cannot be paid from Base right now, or null when it can. */
export function baseProblem({ base, invited }: ServiceStatus, amount: string): string | null {
  if (base.closed) return base.closed;
  if (invited === false) return NOT_INVITED;
  return base.maximum && parseAmount(amount) > parseAmount(base.maximum)
    ? `Payments from Base are limited to ${Number(base.maximum)} USDC on mainnet.`
    : null;
}

/** Accounts are only sent for mainnet, where they decide who may take part. */
export async function loadService(
  network: NetworkName,
  accounts: readonly string[] = [],
): Promise<ServiceStatus> {
  try {
    const query = new URLSearchParams({ network });
    if (network === "mainnet") accounts.forEach((account) => query.append("account", account));
    const response = await fetch(`/api/service?${query}`);
    if (response.ok) return (await response.json()) as ServiceStatus;
  } catch {
    // Reported below.
  }
  const closed = "Totalis could not be reached.";
  return { network, closed, sponsor: null, pilot: null, base: { closed, maximum: null } };
}

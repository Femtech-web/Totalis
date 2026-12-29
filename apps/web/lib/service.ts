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
  /** Whether the account that was asked about may take part. Always true outside a pilot. */
  invited?: boolean;
  /** Paying from Base, which opens separately. */
  base: { closed: string | null; maximum: string | null };
}

/** Why this amount cannot be paid from Base right now, or null when it can. */
export function baseProblem({ base }: ServiceStatus, amount: string): string | null {
  if (base.closed) return base.closed;
  return base.maximum && parseAmount(amount) > parseAmount(base.maximum)
    ? `Payments from Base are limited to ${Number(base.maximum)} USDC on mainnet.`
    : null;
}

export async function loadService(network: NetworkName, account?: string): Promise<ServiceStatus> {
  try {
    const query = new URLSearchParams({ network, ...(account ? { account } : {}) });
    const response = await fetch(`/api/service?${query}`);
    if (response.ok) return (await response.json()) as ServiceStatus;
  } catch {
    // Reported below.
  }
  const closed = "Totalis could not be reached.";
  return { network, closed, sponsor: null, pilot: null, base: { closed, maximum: null } };
}

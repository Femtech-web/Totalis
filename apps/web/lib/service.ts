import type { NetworkName } from "@totalis/core";

/** The most one mainnet payment can ever be, in USDC. Settings can lower it, never raise it. */
export const PILOT_CEILING = 5;

export interface ServiceStatus {
  network: NetworkName;
  /** Null when payments can be made. */
  closed: string | null;
  /** Co-signs every payment so a request cannot be paid twice. */
  sponsor: string | null;
  pilot: { maximum: string } | null;
  /** Whether the account that was asked about may take part. Always true outside a pilot. */
  invited?: boolean;
}

export async function loadService(network: NetworkName, account?: string): Promise<ServiceStatus> {
  try {
    const query = new URLSearchParams({ network, ...(account ? { account } : {}) });
    const response = await fetch(`/api/service?${query}`);
    if (response.ok) return (await response.json()) as ServiceStatus;
  } catch {
    // Reported below.
  }
  return { network, closed: "Totalis could not be reached.", sponsor: null, pilot: null };
}

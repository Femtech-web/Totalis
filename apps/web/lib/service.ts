import type { NetworkName } from "@totalis/core";

export interface ServiceStatus {
  network: NetworkName;
  /** Null when payments can be made. */
  closed: string | null;
  /** Co-signs every payment so a request cannot be paid twice. */
  sponsor: string | null;
  pilot: { maximum: string } | null;
}

export async function loadService(network: NetworkName): Promise<ServiceStatus> {
  try {
    const response = await fetch(`/api/service?network=${network}`);
    if (response.ok) return (await response.json()) as ServiceStatus;
  } catch {
    // Reported below.
  }
  return { network, closed: "Totalis could not be reached.", sponsor: null, pilot: null };
}

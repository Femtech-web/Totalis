import "server-only";
import { loadSponsorState, toDecimal, TotalisError, type NetworkName } from "@totalis/core";
import type { ServiceStatus } from "@/lib/service";
import { serviceFor } from "./config";

/** Whether payments are open on a network, and under what limits. Never throws for "closed". */
export async function describeService(name: NetworkName): Promise<ServiceStatus> {
  try {
    const service = serviceFor(name);
    const sponsor = service.sponsor.publicKey();
    const { paused } = await loadSponsorState(service.network, sponsor);
    return {
      network: name,
      closed: paused,
      sponsor,
      pilot: service.pilot && { maximum: toDecimal(service.pilot.maximum) },
    };
  } catch (error) {
    if (!(error instanceof TotalisError)) throw error;
    return { network: name, closed: error.message, sponsor: null, pilot: null };
  }
}

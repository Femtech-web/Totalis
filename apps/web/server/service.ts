import "server-only";
import {
  assertWithinBudget,
  loadSponsorState,
  ONE,
  toDecimal,
  TotalisError,
  type NetworkName,
} from "@totalis/core";
import type { ServiceStatus } from "@/lib/service";
import { baseMaximum, deliveryService, serviceFor } from "./config";

/**
 * New payments from Base stop while this much of the day's fees is still unspent. It is kept for
 * delivering the ones already on their way, at about 0.03 XLM each.
 */
const DELIVERY_ROOM = ONE;

/** Whether payments are open on a network, and under what limits. Never throws for "closed". */
export async function describeService(
  name: NetworkName,
  account?: string | null,
): Promise<ServiceStatus> {
  const [stellar, base] = await Promise.all([
    describeStellar(name, account),
    name === "mainnet" ? describeBase() : null,
  ]);
  return { ...stellar, base: base ?? { closed: stellar.closed, maximum: null } };
}

async function describeStellar(
  name: NetworkName,
  account?: string | null,
): Promise<Omit<ServiceStatus, "base">> {
  try {
    const service = serviceFor(name);
    const sponsor = service.sponsor.publicKey();
    const { paused } = await loadSponsorState(service.network, sponsor);
    return {
      network: name,
      closed: paused,
      sponsor,
      pilot: service.pilot && { maximum: toDecimal(service.pilot.maximum) },
      ...(account ? { invited: service.pilot?.accounts.has(account) ?? true } : {}),
    };
  } catch (error) {
    if (!(error instanceof TotalisError)) throw error;
    return { network: name, closed: error.message, sponsor: null, pilot: null };
  }
}

async function describeBase(): Promise<ServiceStatus["base"]> {
  try {
    const maximum = toDecimal(baseMaximum());
    const { network, sponsor, limits } = deliveryService("mainnet");
    const state = await loadSponsorState(network, sponsor.publicKey());
    assertWithinBudget(state, limits, "", DELIVERY_ROOM);
    return { closed: null, maximum };
  } catch (error) {
    if (!(error instanceof TotalisError)) throw error;
    return { closed: error.message.replace(" You were not charged.", ""), maximum: null };
  }
}

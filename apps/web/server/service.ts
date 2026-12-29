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
import { baseMaximum, deliveryService, isInvited, missingSettings, serviceFor } from "./config";

/**
 * New payments from Base stop while this much of the day's fees is still unspent. It is kept for
 * delivering the ones already on their way, at about 0.03 XLM each.
 */
const DELIVERY_ROOM = ONE;

/**
 * Whether payments are open on a network, and under what limits. Never throws for "closed".
 * With accounts, it also says whether all of them may take part.
 */
export async function describeService(
  name: NetworkName,
  accounts: readonly string[] = [],
): Promise<ServiceStatus> {
  const [stellar, base] = await Promise.all([
    describeStellar(name),
    name === "mainnet" ? describeBase() : null,
  ]);
  return {
    ...stellar,
    base: base ?? { closed: stellar.closed, maximum: null },
    ...(name === "mainnet" ? { missing: missingSettings() } : {}),
    ...(accounts.length ? { invited: name === "testnet" || accounts.every(isInvited) } : {}),
  };
}

async function describeStellar(name: NetworkName): Promise<Omit<ServiceStatus, "base">> {
  try {
    const service = serviceFor(name);
    const sponsor = service.sponsor.publicKey();
    const state = await loadSponsorState(service.network, sponsor);
    if (service.pilot) assertWithinBudget(state, service.limits, "", 0n);
    return {
      network: name,
      closed: state.paused,
      sponsor,
      pilot: service.pilot && { maximum: toDecimal(service.pilot.maximum) },
    };
  } catch (error) {
    if (!(error instanceof TotalisError)) throw error;
    return { network: name, closed: plain(error), sponsor: null, pilot: null };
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
    return { closed: plain(error), maximum: null };
  }
}

const plain = ({ message }: TotalisError) => message.replace(" You were not charged.", "");

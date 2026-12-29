import "server-only";
import { assertWithinBudget, loadSponsorState, type Stroops } from "@totalis/core";
import type { Service } from "./config";

interface Reservation {
  sponsor: string;
  payer: string;
  fee: Stroops;
}

/** Payments this instance has accepted that the ledger cannot show yet. */
const inFlight = new Set<Reservation>();

/** Checks the sponsor's limits, then holds this payment's share of them until it is released. */
export async function reserveBudget(
  { network, sponsor, limits }: Service,
  payer: string,
  fee: Stroops,
): Promise<() => void> {
  const address = sponsor.publicKey();
  const state = await loadSponsorState(network, address);
  const perPayer = new Map(state.perPayer);
  let { feesToday } = state;
  for (const held of inFlight) {
    if (held.sponsor !== address) continue;
    feesToday += held.fee;
    perPayer.set(held.payer, (perPayer.get(held.payer) ?? 0) + 1);
  }
  assertWithinBudget({ ...state, feesToday, perPayer }, limits, payer, fee);
  const reservation = { sponsor: address, payer, fee };
  inFlight.add(reservation);
  return () => inFlight.delete(reservation);
}

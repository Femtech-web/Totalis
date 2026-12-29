import "server-only";
import {
  buildInboundDelivery,
  listInbound,
  loadAccount,
  loadArrival,
  submitClassic,
  TotalisError,
  type Departure,
  type NetworkName,
  type SignedMessage,
} from "@totalis/core";
import { after } from "next/server";
import { reserveDelivery } from "./budget";
import { deliveryService, isInvited, type Service } from "./config";

const delivering = new Set<string>();

/**
 * Submits the Stellar transaction that pays the merchant. Safe to call any number of times:
 * Circle's contract accepts each message once and only ever pays the account written in it.
 * "refused" means Stellar would not take it, which nearly always means it had already arrived.
 */
export async function deliver(
  service: Omit<Service, "pilot">,
  { hash, account: merchant }: Departure,
  message: SignedMessage,
): Promise<"delivered" | "refused" | "unsure"> {
  if (delivering.has(hash)) return "unsure";
  delivering.add(hash);
  const { network, sponsor } = service;
  let release: (() => void) | undefined;
  try {
    const account = await loadAccount(network, sponsor.publicKey());
    if (!account) throw new TotalisError("network_unavailable", "The sponsor is not set up.");
    const transaction = await buildInboundDelivery(network, message, {
      address: sponsor.publicKey(),
      sequence: account.sequence,
    });
    release = await reserveDelivery(service, merchant, BigInt(transaction.fee));
    transaction.sign(sponsor);
    await submitClassic(network, transaction, Number(transaction.timeBounds!.maxTime));
    return "delivered";
  } catch (error) {
    // Someone else may have delivered it, or our sequence number was taken. The caller looks again.
    if (error instanceof TotalisError && error.code === "sponsorship_denied") throw error;
    if (!(error instanceof TotalisError)) console.error("delivery", hash, error);
    return error instanceof TotalisError && error.code === "bridge_unavailable"
      ? "refused"
      : "unsure";
  } finally {
    release?.();
    delivering.delete(hash);
  }
}

const SWEEP_EVERY_MS = 60_000;
const lastSweep = new Map<NetworkName, number>();
/** When to look at a payment again. Most have arrived and never need it. */
const lookAgain = new Map<string, number>();
const HOUR_MS = 3_600_000;

/**
 * Finishes payments that left Base and never arrived, because the customer closed the page before
 * Circle signed. Found in Base's public log, so nothing has to be stored. On mainnet only invited
 * merchants are served, so strangers cannot spend the fee budget.
 */
export async function sweep(name: NetworkName): Promise<number> {
  const service = deliveryService(name);
  const { network } = service;
  let finished = 0;
  for (const chain of network.bridge.chains) {
    for (const departure of await listInbound(network, chain)) {
      if (Date.now() < (lookAgain.get(departure.hash) ?? 0)) continue;
      if (name === "mainnet" && !isInvited(departure.account)) continue;
      const message = await loadArrival(network, chain, departure);
      if (!message) continue;
      const outcome = await deliver(service, departure, message);
      if (outcome === "delivered") finished++;
      if (outcome !== "unsure") lookAgain.set(departure.hash, Date.now() + HOUR_MS);
    }
  }
  return finished;
}

/** Sweeps once this response has been sent, at most once a minute on each server. */
export function sweepLater(name: NetworkName): void {
  if (Date.now() - (lastSweep.get(name) ?? 0) < SWEEP_EVERY_MS) return;
  lastSweep.set(name, Date.now());
  after(async () => {
    try {
      await sweep(name);
    } catch (error) {
      // A network that is not set up, or has spent its fees for today, has nothing to finish now.
      if (!(error instanceof TotalisError)) console.error("sweep", name, error);
    }
  });
}

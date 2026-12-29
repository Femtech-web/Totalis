import "server-only";
import { Keypair } from "@stellar/stellar-sdk";
import {
  isRemote,
  NETWORKS,
  ONE,
  parseAmount,
  TotalisError,
  type NetworkConfig,
  type NetworkName,
  type PaymentRequest,
  type SponsorLimits,
  type Stroops,
} from "@totalis/core";

export const testnet = NETWORKS.testnet;

function key(name: string): Keypair {
  const secret = process.env[name];
  if (!secret) {
    throw new TotalisError("network_unavailable", "This service is not configured yet.", {
      cause: `${name} is missing`,
    });
  }
  return Keypair.fromSecret(secret);
}

export const faucetKey = () => key("TOTALIS_FAUCET_SECRET");

export interface Pilot {
  /** Stellar accounts allowed to pay or be paid. */
  accounts: ReadonlySet<string>;
  /** The most one payment can be, in the settlement asset. */
  maximum: Stroops;
}

export interface Service {
  network: NetworkConfig;
  sponsor: Keypair;
  limits: SponsorLimits;
  pilot: Pilot | null;
}

const XLM = (amount: number) => BigInt(amount) * ONE;

const TESTNET_LIMITS: SponsorLimits = {
  dailyFees: XLM(100),
  dailyPerPayer: 40,
  lockedReserve: XLM(4_000),
  floor: XLM(100),
};
const MAINNET_LIMITS: SponsorLimits = {
  dailyFees: XLM(2),
  dailyPerPayer: 5,
  lockedReserve: XLM(45),
  floor: XLM(5),
};
/** The environment can lower the pilot's cap, never raise it. */
const PILOT_CEILING = 5n * ONE;

/**
 * Mainnet needs three separate things to be set, and its own key. Any one missing keeps it off,
 * and a testnet key can never sign for it.
 */
export function serviceFor(name: NetworkName): Service {
  if (name === "testnet") {
    return {
      network: NETWORKS.testnet,
      sponsor: key("TOTALIS_SPONSOR_SECRET"),
      limits: TESTNET_LIMITS,
      pilot: null,
    };
  }
  const accounts = (process.env.TOTALIS_PILOT_ACCOUNTS ?? "").split(",").map((item) => item.trim());
  const listed = new Set(accounts.filter(Boolean));
  if (process.env.TOTALIS_MAINNET_PILOT !== "on" || listed.size === 0) {
    throw new TotalisError("sponsorship_denied", "Mainnet payments are switched off.");
  }
  const cap = parseAmount(process.env.TOTALIS_PILOT_MAX ?? "5");
  return {
    network: NETWORKS.mainnet,
    sponsor: key("TOTALIS_MAINNET_SPONSOR_SECRET"),
    limits: MAINNET_LIMITS,
    pilot: { accounts: listed, maximum: cap < PILOT_CEILING ? cap : PILOT_CEILING },
  };
}

/** Both sides have to be in the pilot, the amount under the cap, the merchant paid in USDC. */
export function assertPilot(service: Service, request: PaymentRequest, payer?: string): void {
  const { pilot, network } = service;
  if (!pilot) return;
  const refuse = (message: string): never => {
    throw new TotalisError("sponsorship_denied", message);
  };
  if (isRemote(request.to)) refuse("The mainnet pilot only settles on Stellar.");
  if (request.asset !== network.circleUsdc) refuse("The mainnet pilot settles in USDC only.");
  if (parseAmount(request.amount) > pilot.maximum) {
    refuse("This payment is above the mainnet pilot's limit.");
  }
  if (!pilot.accounts.has(request.to)) refuse("This merchant is not in the mainnet pilot.");
  if (payer && !pilot.accounts.has(payer)) refuse("This wallet is not in the mainnet pilot.");
}

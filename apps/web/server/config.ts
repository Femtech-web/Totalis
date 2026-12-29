import "server-only";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import {
  isRemote,
  NETWORKS,
  parseEvmAddress,
  ONE,
  parseAmount,
  toDecimal,
  TotalisError,
  type NetworkConfig,
  type NetworkName,
  type PaymentRequest,
  type SponsorLimits,
  type Stroops,
} from "@totalis/core";
import { MAINNET_CEILING } from "@/lib/service";

export const testnet = NETWORKS.testnet;

function key(name: string): Keypair {
  const secret = process.env[name];
  if (!secret) {
    throw new TotalisError("network_unavailable", "This service is not configured yet.", {
      cause: `${name} is missing`,
    });
  }
  return Keypair.fromSecret(secret.trim());
}

export const faucetKey = () => key("TOTALIS_FAUCET_SECRET");

export interface Pilot {
  /** Accounts allowed to pay or be paid, on Stellar and on Base. */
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
const CEILING = BigInt(MAINNET_CEILING) * ONE;

function mainnetMaximum(): Stroops {
  const cap = parseAmount(process.env.TOTALIS_PILOT_MAX ?? String(MAINNET_CEILING));
  return cap < CEILING ? cap : CEILING;
}

const isOn = (name: string) => /^(on|true)$/i.test((process.env[name] ?? "").trim());

/** Everyone invited to pay or be paid on mainnet. Base addresses ignore upper and lower case. */
export function pilotAccounts(): ReadonlySet<string> {
  const listed = (process.env.TOTALIS_PILOT_ACCOUNTS ?? "").split(/[\s,]+/).filter(Boolean);
  return new Set(listed.map(accountKey));
}

function accountKey(account: string): string {
  try {
    return parseEvmAddress(account);
  } catch {
    return account;
  }
}

export const isInvited = (account: string) => pilotAccounts().has(accountKey(account));

/** The settings mainnet still needs, by name. Never their values. */
export function missingSettings(): string[] {
  const { TOTALIS_MAINNET_SPONSOR_SECRET: secret = "" } = process.env;
  return [
    !isOn("TOTALIS_MAINNET_PILOT") && "TOTALIS_MAINNET_PILOT",
    pilotAccounts().size === 0 && "TOTALIS_PILOT_ACCOUNTS",
    !StrKey.isValidEd25519SecretSeed(secret.trim()) && "TOTALIS_MAINNET_SPONSOR_SECRET",
  ].filter((name): name is string => Boolean(name));
}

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
  const accounts = pilotAccounts();
  if (!isOn("TOTALIS_MAINNET_PILOT") || accounts.size === 0) {
    throw new TotalisError("sponsorship_denied", "Mainnet payments are not open yet.");
  }
  return {
    ...deliveryService("mainnet"),
    pilot: { accounts, maximum: mainnetMaximum() },
  };
}

/**
 * Finishes payments that have already left Base. It needs the key and no switch, because switching
 * payments off must never strand money that is on its way.
 */
export function deliveryService(name: NetworkName): Omit<Service, "pilot"> {
  if (name === "testnet") return serviceFor(name);
  return {
    network: NETWORKS.mainnet,
    sponsor: key("TOTALIS_MAINNET_SPONSOR_SECRET"),
    limits: MAINNET_LIMITS,
  };
}

/**
 * The most a new mainnet payment from Base may be. It is part of the pilot, for the same invited
 * accounts, and has a second switch because money that leaves Base cannot be called back.
 */
export function baseMaximum(): Stroops {
  const { pilot } = serviceFor("mainnet");
  if (!isOn("TOTALIS_MAINNET_BASE")) {
    throw new TotalisError("sponsorship_denied", "Paying from Base is not open on mainnet yet.");
  }
  return pilot!.maximum;
}

/** Both sides have to be in the pilot, the amount under the cap, the merchant paid in USDC. */
export function assertPilot(service: Service, request: PaymentRequest, payer?: string): void {
  const { pilot, network } = service;
  if (!pilot) return;
  const refuse = (message: string): never => {
    throw new TotalisError("sponsorship_denied", message);
  };
  if (isRemote(request.to)) refuse("On mainnet, payments can only arrive on Stellar for now.");
  if (request.asset !== network.circleUsdc)
    refuse("On mainnet, merchants are paid in USDC only for now.");
  if (parseAmount(request.amount) > pilot.maximum) {
    refuse(
      `Mainnet payments are limited to ${toDecimal(pilot.maximum).replace(/\.?0+$/, "")} USDC.`,
    );
  }
  if (!pilot.accounts.has(request.to))
    refuse("This merchant is not invited to mainnet payments yet.");
  if (payer && !pilot.accounts.has(payer))
    refuse("This wallet is not invited to mainnet payments yet.");
}

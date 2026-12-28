import { TotalisError } from "./errors";

/** Every classic Stellar asset uses seven decimals, so all amounts are integers of 10^-7. */
export type Stroops = bigint;

export const DECIMALS = 7;
export const ONE: Stroops = 10_000_000n;
export const BPS = 10_000n;
const MAX_AMOUNT = (1n << 63n) - 1n;

export function parseAmount(input: string): Stroops {
  if (!/^(0|[1-9]\d*)(\.\d{1,7})?$/.test(input)) {
    throw new TotalisError("invalid_amount", `"${input}" is not a valid Stellar amount.`);
  }
  const [whole = "0", fraction = ""] = input.split(".");
  const amount = BigInt(whole) * ONE + BigInt(fraction.padEnd(DECIMALS, "0"));
  if (amount > MAX_AMOUNT) throw new TotalisError("invalid_amount", "The amount is too large.");
  return amount;
}

export function parsePositiveAmount(input: string): Stroops {
  const amount = parseAmount(input);
  if (amount <= 0n) throw new TotalisError("invalid_amount", "The amount must be above zero.");
  return amount;
}

/** Exact decimal string, always seven places: the format Horizon and the SDK use. */
export function toDecimal(amount: Stroops): string {
  const sign = amount < 0n ? "-" : "";
  const absolute = amount < 0n ? -amount : amount;
  const fraction = (absolute % ONE).toString().padStart(DECIMALS, "0");
  return `${sign}${absolute / ONE}.${fraction}`;
}

/** Human display. Rounds down so a balance is never shown as larger than it is. */
export function formatAmount(amount: Stroops, minimumPlaces = 2, maximumPlaces = 2): string {
  const [whole = "0", fraction = ""] = toDecimal(amount).split(".");
  let places = fraction.slice(0, maximumPlaces);
  while (places.length > minimumPlaces && places.endsWith("0")) places = places.slice(0, -1);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return places ? `${grouped}.${places}` : grouped;
}

export function mulDivFloor(a: bigint, b: bigint, divisor: bigint): bigint {
  return (a * b) / divisor;
}

export function mulDivCeil(a: bigint, b: bigint, divisor: bigint): bigint {
  return (a * b + divisor - 1n) / divisor;
}

export function minimum(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

export function maximum(a: bigint, b: bigint): bigint {
  return a > b ? a : b;
}

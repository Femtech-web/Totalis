import { assetCode, formatAmount, parseAmount } from "@totalis/core";

export const shortAddress = (address: string) => `${address.slice(0, 5)}…${address.slice(-5)}`;

export function money(amount: bigint, asset: string, places = 2): string {
  return `${formatAmount(amount, 2, places)} ${assetCode(asset)}`;
}

/** For amounts already on a receipt, where the exact figure matters more than brevity. */
export function exactMoney(amount: string, asset: string): string {
  return `${formatAmount(parseAmount(amount), 2, 7)} ${assetCode(asset)}`;
}

export function approximate(units: number, asset: string): string {
  return money(BigInt(Math.max(0, Math.round(units))), asset);
}

/** Exact when the price needs it, two places otherwise. */
export function fullMoney(amount: bigint, asset: string): string {
  return `${formatAmount(amount, 2, 7)} ${assetCode(asset)}`;
}

export function percent(value: number, places = 1): string {
  return `${(value * 100).toFixed(places)}%`;
}

export function dateTime(at: number | string): string {
  const date = typeof at === "number" ? new Date(at * 1000) : new Date(at);
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  const wallet = (error as { message?: unknown } | null)?.message;
  const text = message || (typeof wallet === "string" ? wallet : "");
  if (/reject|denied|declin|cancel|closed the modal/i.test(text)) {
    return "The request was declined in your wallet. Nothing was exchanged or paid.";
  }
  return text && text.length < 260 ? text : "Something went wrong. Nothing was exchanged or paid.";
}

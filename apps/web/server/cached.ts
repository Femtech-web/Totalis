import "server-only";
import { unstable_cache } from "next/cache";

const write = (_: string, value: unknown) =>
  typeof value === "bigint" ? { $bigint: value.toString() } : value;
const read = (_: string, value: unknown) =>
  value && typeof value === "object" && "$bigint" in value ? BigInt(String(value.$bigint)) : value;

/**
 * Shares one answer between all visitors for a while. Without it, every visit to a live page would
 * send dozens of reads to Stellar's public servers, which limit how many they accept.
 */
export function cached<T>(name: string, seconds: number, load: () => Promise<T>): Promise<T> {
  return unstable_cache(async () => JSON.stringify(await load(), write), [name], {
    revalidate: seconds,
  })().then((text) => JSON.parse(text, read) as T);
}

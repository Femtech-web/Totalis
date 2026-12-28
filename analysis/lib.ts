import { mkdirSync, writeFileSync } from "node:fs";
import { getJson, HttpError, NETWORKS } from "@totalis/core";

export const network = NETWORKS.mainnet;

/** Deterministic, so the same seed and end ledger always select the same sample. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await task(items[index]!, index);
      }
    }),
  );
  return results;
}

/** Public endpoints limit bursts. Dropping a request would bias the sample, so wait instead. */
export async function patiently<T>(request: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request();
    } catch (error) {
      const status = statusOf(error);
      if (attempt === 6 || (status !== 429 && status < 500)) throw error;
      console.error(`HTTP ${status}, waiting ${2 ** attempt} s`);
      await new Promise((resolve) => setTimeout(resolve, 1_000 * 2 ** attempt));
    }
  }
}

function statusOf(error: unknown): number {
  const { cause, response } = error as { cause?: unknown; response?: { status?: number } };
  if (cause instanceof HttpError) return cause.status;
  return response?.status ?? 599;
}

export const read = <T>(url: string) => patiently(() => getJson<T>(url));

export function save(name: string, value: unknown): void {
  const directory = new URL("./results/", import.meta.url);
  mkdirSync(directory, { recursive: true });
  writeFileSync(new URL(`${name}.json`, directory), `${JSON.stringify(value, null, 2)}\n`);
}

export const share = (part: number, whole: number) =>
  whole ? Number(((100 * part) / whole).toFixed(2)) : 0;

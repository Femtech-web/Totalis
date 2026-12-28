import { TotalisError } from "./errors";

const TIMEOUT_MS = 12_000;
const RETRY_DELAYS_MS = [250, 900];

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
  ) {
    super(`HTTP ${status} from ${new URL(url).host}`);
    this.name = "HttpError";
  }
}

/** GET with a timeout. Retries only what is worth retrying: dropped connections, 429 and 5xx. */
export async function getJson<T>(url: string): Promise<T> {
  let failure: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt - 1]));
    try {
      const response = await fetch(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      if (response.ok) return (await response.json()) as T;
      failure = new HttpError(response.status, url);
      if (response.status !== 429 && response.status < 500) throw failure;
    } catch (error) {
      if (error instanceof HttpError && error.status !== 429 && error.status < 500) throw error;
      failure = error;
    }
  }
  throw new TotalisError(
    "network_unavailable",
    "Stellar could not be reached. Try again shortly.",
    {
      cause: failure,
    },
  );
}

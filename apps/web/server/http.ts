import "server-only";
import { TotalisError, type TotalisErrorCode } from "@totalis/core";

const STATUS: Partial<Record<TotalisErrorCode, number>> = {
  invalid_request: 400,
  invalid_amount: 400,
  invalid_asset: 400,
  request_expired: 410,
  already_paid: 409,
  sponsorship_denied: 403,
  payments_paused: 503,
  network_unavailable: 503,
};

const MAX_BODY_BYTES = 64 * 1024;

/** Best effort per instance. It slows casual abuse of testnet funds, nothing more. */
export function rateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (request: Request) => {
    const caller = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const now = Date.now();
    const recent = (hits.get(caller) ?? []).filter((at) => now - at < windowMs);
    if (recent.length >= limit) {
      throw new TotalisError("sponsorship_denied", "Too many attempts. Wait a minute and retry.");
    }
    if (hits.size > 5_000) hits.clear();
    hits.set(caller, [...recent, now]);
  };
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new TotalisError("invalid_request", "The request is too large.");
  }
  try {
    const body: unknown = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    // Falls through to the shared error below.
  }
  throw new TotalisError("invalid_request", "The request is not valid JSON.");
}

export function errorResponse(error: unknown, headers?: HeadersInit): Response {
  if (error instanceof TotalisError) {
    if (error.cause) console.error(error.code, error.cause);
    return Response.json(
      { error: { code: error.code, message: error.message } },
      { status: STATUS[error.code] ?? 422, headers },
    );
  }
  console.error(error);
  return Response.json(
    {
      error: {
        code: "network_unavailable",
        message: "Something went wrong on our side. Check the payment status before retrying.",
      },
    },
    { status: 500, headers },
  );
}

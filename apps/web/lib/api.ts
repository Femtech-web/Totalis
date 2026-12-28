import { TotalisError, type TotalisErrorCode } from "@totalis/core";

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (cause) {
    throw new TotalisError(
      "network_unavailable",
      "Could not reach Totalis. Check your connection.",
      {
        cause,
      },
    );
  }
  const payload = (await response.json().catch(() => null)) as
    | (T & { error?: { code: TotalisErrorCode; message: string } })
    | null;
  if (payload?.error) throw new TotalisError(payload.error.code, payload.error.message);
  if (!response.ok || !payload) {
    throw new TotalisError("network_unavailable", "Totalis did not answer. Try again shortly.");
  }
  return payload;
}

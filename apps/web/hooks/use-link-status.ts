"use client";

import { useEffect, useState } from "react";

export type LinkStatus = "checking" | "open" | "in_transit" | "paid" | "expired" | "unknown";

const FINAL: ReadonlySet<LinkStatus> = new Set(["paid", "expired"]);

/** What the ledger says about a payment link. Asks again until the answer cannot change. */
export function useLinkStatus(token: string, everyMs: number): LinkStatus {
  const [status, setStatus] = useState<LinkStatus>("checking");
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      let next: LinkStatus = "unknown";
      if (document.visibilityState === "visible") {
        try {
          const response = await fetch(`/api/status?request=${encodeURIComponent(token)}`);
          if (response.ok) next = ((await response.json()) as { status: LinkStatus }).status;
        } catch {
          // Shown as unknown, and asked again.
        }
        if (!active) return;
        setStatus((current) => (next === "unknown" && current !== "checking" ? current : next));
      }
      if (active && !FINAL.has(next)) timer = setTimeout(() => void ask(), everyMs);
    };
    void ask();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [everyMs, token]);
  return status;
}

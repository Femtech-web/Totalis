"use client";

import { useCallback, useEffect, useState } from "react";
import { checkReceiver, looksComplete, type Receiver, type ReceiverCheck } from "@/lib/receiver";

const PAUSE_MS = 400;

/** Checks a receiving account while its owner is still filling in the form. */
export function useReceiver({ network, chain, account, asset, amount }: Receiver): {
  check: ReceiverCheck | "checking" | null;
  again: () => void;
} {
  const [answer, setAnswer] = useState<{ key: string; check: ReceiverCheck | null } | null>(null);
  const [round, setRound] = useState(0);
  const complete = looksComplete(chain, account);
  const key = `${network.name}|${chain?.chainId ?? ""}|${account}|${asset}|${amount}|${round}`;

  useEffect(() => {
    if (!complete) return;
    let active = true;
    const timer = setTimeout(() => {
      void checkReceiver({ network, chain, account, asset, amount })
        // Without an answer the form still works, and checks once more when it is submitted.
        .catch(() => null)
        .then((check) => active && setAnswer({ key, check }));
    }, PAUSE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [account, amount, asset, chain, complete, key, network]);

  const again = useCallback(() => setRound((current) => current + 1), []);
  const check = !complete ? null : answer?.key === key ? answer.check : "checking";
  return { check, again };
}

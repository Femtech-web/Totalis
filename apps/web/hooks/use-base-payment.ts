"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  approvalCall,
  assertCanReceive,
  findInbound,
  findPayment,
  inboundCall,
  inboundIncluded,
  isEvmHash,
  loadInboundFunds,
  NETWORKS,
  parseAmount,
  quoteInbound,
  requestId,
  TotalisError,
  type EvmAddress,
  type EvmHash,
  type InboundFunds,
  type InboundProgress,
  type InboundQuote,
  type PaymentReceipt,
  type PaymentRequest,
  type RemoteChain,
} from "@totalis/core";
import { postJson } from "@/lib/api";
import { connectEvm, type EvmWallet } from "@/lib/evm";
import { errorMessage } from "@/lib/format";
import { baseProblem, loadService, type ServiceStatus } from "@/lib/service";

export type BaseStage =
  | "start"
  | "connecting"
  | "review"
  | "approving"
  | "paying"
  | "departed"
  | "attested";

export interface BaseReview {
  quote: InboundQuote;
  funds: InboundFunds;
}

interface Sent {
  hash: EvmHash;
  payer: EvmAddress;
}

const POLL_MS = 2_000;
/** A wallet can replace a transaction with a faster copy, which changes its hash. */
const REPLACED_AFTER_MS = 45_000;

const keyFor = (request: PaymentRequest) => `totalis:sent:${requestId(request)}`;

/** A payment sent from this browser that had not arrived when the page was closed. */
export function readSent(request: PaymentRequest): Sent | null {
  try {
    const sent = JSON.parse(localStorage.getItem(keyFor(request)) ?? "null") as Sent | null;
    return sent && isEvmHash(sent.hash) ? sent : null;
  } catch {
    return null;
  }
}

function writeSent(request: PaymentRequest, sent: Sent | null) {
  try {
    if (sent) localStorage.setItem(keyFor(request), JSON.stringify(sent));
    else localStorage.removeItem(keyFor(request));
  } catch {
    // Only the resume after a reload is lost. The chain can still be searched by account.
  }
}

/** Pays a merchant on Stellar with USDC the customer holds on another chain. */
export function useBasePayment(
  request: PaymentRequest,
  token: string,
  chain: RemoteChain,
  settle: (receipt: PaymentReceipt) => void,
) {
  const network = NETWORKS[request.network];
  const [stage, setStage] = useState<BaseStage>("start");
  const [wallet, setWallet] = useState<EvmWallet | null>(null);
  const [review, setReview] = useState<BaseReview | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const follow = useCallback(
    (next: Sent) => {
      writeSent(request, next);
      setSent(next);
      setError(null);
      setStage("departed");
    },
    [request],
  );

  useEffect(() => {
    const earlier = readSent(request);
    if (earlier) follow(earlier);
  }, [follow, request]);

  useEffect(() => {
    if (!sent) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();
    const poll = async () => {
      try {
        const progress = await postJson<Pick<InboundProgress, "stage" | "receipt">>(
          "/api/deliver",
          { request: token, hash: sent.hash },
        );
        if (!active) return;
        setError(null);
        if (progress.receipt) {
          writeSent(request, null);
          return settle(progress.receipt);
        }
        if (progress.stage === "attested") setStage("attested");
        else if (Date.now() - started > REPLACED_AFTER_MS) {
          const found = await findInbound(chain, request, sent.payer).catch(() => null);
          if (active && found && found !== sent.hash) return follow({ ...sent, hash: found });
        }
      } catch (cause) {
        if (!active) return;
        if (cause instanceof TotalisError && cause.code === "rejected_transaction") {
          writeSent(request, null);
          setSent(null);
          setError(cause.message);
          return setStage("start");
        }
        setError(errorMessage(cause).replace(" Nothing was exchanged or paid.", ""));
      }
      timer = setTimeout(() => void poll(), POLL_MS);
    };
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [chain, follow, request, sent, settle, token]);

  const load = useCallback(
    async (payer: EvmAddress) => {
      const [quote, funds] = await Promise.all([
        quoteInbound(network, request, chain),
        loadInboundFunds(chain, payer),
      ]);
      setReview({ quote, funds });
      return { quote, funds };
    },
    [chain, network, request],
  );

  const connect = useCallback(async () => {
    setError(null);
    setStage("connecting");
    try {
      const connected = await connectEvm(chain);
      setWallet(connected);
      const earlier = await findInbound(chain, request, connected.address);
      if (earlier) return follow({ hash: earlier, payer: connected.address });
      assertOpen(await loadService(network.name, [request.to, connected.address]), request.amount);
      await load(connected.address);
      setStage("review");
    } catch (cause) {
      setError(errorMessage(cause));
      setStage("start");
    }
  }, [chain, follow, load, network.name, request]);

  const pay = useCallback(async () => {
    if (!wallet || busy.current) return;
    busy.current = true;
    setError(null);
    setStage("approving");
    try {
      const [{ quote, funds }, paid, earlier] = await Promise.all([
        load(wallet.address),
        findPayment(network, request),
        findInbound(chain, request, wallet.address),
      ]);
      if (paid.status === "paid") return settle(paid.receipt);
      if (earlier) return follow({ hash: earlier, payer: wallet.address });
      // Nothing can be undone after this, so both are asked again: would it arrive, and may it?
      const [service] = await Promise.all([
        loadService(network.name, [request.to, wallet.address]),
        assertCanReceive(network, request.to, request.asset, parseAmount(request.amount)),
      ]);
      assertOpen(service, request.amount);
      if (funds.usdc < quote.burned) {
        throw new TotalisError("insufficient_value", "This wallet no longer has enough USDC.");
      }
      if (funds.allowance < quote.burned) {
        const approval = await wallet.send(approvalCall(chain, quote));
        await untilIncluded(chain, approval);
      }
      setStage("paying");
      const hash = await wallet.send(inboundCall(network, request, chain, quote));
      follow({ hash, payer: wallet.address });
    } catch (cause) {
      setError(errorMessage(cause));
      setStage("review");
      void load(wallet.address).catch(() => undefined);
    } finally {
      busy.current = false;
    }
  }, [chain, follow, load, network, request, settle, wallet]);

  return { stage, wallet, review, sent, error, connect, pay };
}

function assertOpen(service: ServiceStatus, amount: string): void {
  const closed = baseProblem(service, amount);
  if (closed) throw new TotalisError("payments_paused", closed);
}

async function untilIncluded(chain: RemoteChain, hash: EvmHash): Promise<void> {
  const PATIENCE_MS = 120_000;
  const started = Date.now();
  while (Date.now() - started < PATIENCE_MS) {
    if (await inboundIncluded(chain, hash)) return;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new TotalisError(
    "network_unavailable",
    `${chain.name} has not confirmed the approval yet. Nothing was paid. Try again in a minute.`,
  );
}

export type BasePayment = ReturnType<typeof useBasePayment>;

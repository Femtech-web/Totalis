"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  assertCanReceive,
  buildCreditPayment,
  buildPayment,
  findPayment,
  isExpired,
  loadMarket,
  loadWallet,
  NETWORKS,
  parseAmount,
  planCredit,
  quoteDeadline,
  quoteFrom,
  requestId,
  TotalisError,
  type AssetId,
  type CreditMarket,
  type CreditResult,
  type MarketSnapshot,
  type NetworkConfig,
  type PaymentReceipt,
  type PaymentRequest,
  type Quote,
  type Wallet,
} from "@totalis/core";
import { postJson } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import {
  connectWallet,
  openPracticeWallet,
  type ConnectedWallet,
  type PracticeProfile,
} from "@/lib/wallet";

export type Method = "balances" | "credit";
export type Stage =
  | "connect"
  | "connecting"
  | "quoting"
  | "review"
  | "signing"
  | "submitting"
  | "confirming"
  | "paid"
  | "expired"
  | "blocked";

interface Funds {
  wallet: Wallet;
  market: MarketSnapshot;
}

const REFRESH_MS = 40_000;
const STALE_MS = 50_000;
const LEDGER_MARGIN_MS = 15_000;

export function useCheckout(request: PaymentRequest, token: string) {
  const network = NETWORKS[request.network];
  const amount = parseAmount(request.amount);
  const [stage, setStage] = useState<Stage>("connect");
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [funds, setFunds] = useState<Funds | null>(null);
  const [creditMarket, setCreditMarket] = useState<CreditMarket | null>(null);
  const [excluded, setExcluded] = useState<ReadonlySet<AssetId>>(new Set());
  const [method, setMethod] = useState<Method>("balances");
  const [consent, setConsent] = useState(false);
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const quote: Quote | null = useMemo(
    () =>
      funds
        ? quoteFrom(network, funds.wallet, funds.market, request.asset, amount, {
            excluded,
            sponsored: true,
          })
        : null,
    [amount, excluded, funds, network, request.asset],
  );

  const credit: CreditResult | null = useMemo(
    () =>
      quote && creditMarket ? planCredit(creditMarket, quote.sources, request.asset, amount) : null,
    [amount, creditMarket, quote, request.asset],
  );

  const settle = useCallback((paid: PaymentReceipt) => {
    setReceipt(paid);
    setError(null);
    setStage("paid");
  }, []);

  useEffect(() => {
    let active = true;
    void findPayment(network, request)
      .then((found) => {
        if (!active) return;
        if (found.status === "paid") settle(found.receipt);
        else if (isExpired(request)) setStage("expired");
      })
      .catch(() => undefined);
    void assertCanReceive(network, request.to, request.asset, amount).catch((cause: unknown) => {
      if (!active || !(cause instanceof TotalisError)) return;
      if (cause.code === "merchant_cannot_receive") {
        setStage((current) => (current === "connect" ? "blocked" : current));
      }
    });
    return () => {
      active = false;
    };
  }, [amount, network, request, settle]);

  const refresh = useCallback(
    async (address: string): Promise<Funds> => {
      const owned = await loadWallet(network, address);
      const assets = new Set([
        ...owned.holdings.map(({ asset }) => asset.id),
        ...owned.claimables.map(({ asset }) => asset.id),
      ]);
      const market = await loadMarket(network, [...assets], request.asset);
      const next = { wallet: owned, market };
      setFunds(next);
      return next;
    },
    [network, request.asset],
  );

  const loadCredit = useCallback(
    async (address: string) => {
      const pool = network.lendingPools[0];
      if (!pool || !network.settlementContract) return;
      try {
        const { loadCreditMarket } = await import("@totalis/core/credit-market");
        setCreditMarket(await loadCreditMarket(network, pool, address, request.asset));
      } catch {
        setCreditMarket(null);
      }
    },
    [network, request.asset],
  );

  const open = useCallback(
    async (connect: () => Promise<ConnectedWallet>) => {
      setError(null);
      setStage("connecting");
      try {
        await assertCanReceive(network, request.to, request.asset, amount);
        const connected = await connect();
        setWallet(connected);
        setStage("quoting");
        await refresh(connected.address);
        setStage("review");
        void loadCredit(connected.address);
      } catch (cause) {
        setWallet(null);
        setFunds(null);
        setError(errorMessage(cause));
        setStage("connect");
      }
    },
    [amount, loadCredit, network, refresh, request.asset, request.to],
  );

  const connect = useCallback(() => open(() => connectWallet(network)), [network, open]);
  const practice = useCallback(
    (profile: PracticeProfile) => open(() => openPracticeWallet(profile)),
    [open],
  );

  const disconnect = useCallback(async () => {
    await wallet?.disconnect().catch(() => undefined);
    setWallet(null);
    setFunds(null);
    setCreditMarket(null);
    setExcluded(new Set());
    setMethod("balances");
    setConsent(false);
    setError(null);
    setStage("connect");
  }, [wallet]);

  useEffect(() => {
    if (stage !== "review" || !wallet) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && !busy.current) {
        void refresh(wallet.address).catch(() => undefined);
      }
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh, stage, wallet]);

  const toggleAsset = useCallback((asset: AssetId) => {
    setExcluded((current) => {
      const next = new Set(current);
      if (!next.delete(asset)) next.add(asset);
      return next;
    });
  }, []);

  const choose = useCallback((next: Method) => {
    setMethod(next);
    setConsent(false);
  }, []);

  const pay = useCallback(async () => {
    if (!wallet || !quote || busy.current) return;
    busy.current = true;
    setError(null);
    setStage("signing");
    try {
      if (Date.now() - quote.market.takenAt > STALE_MS) {
        await refresh(wallet.address);
        throw new TotalisError(
          "quote_expired",
          "The prices were out of date, so we refreshed them. Check the amounts and pay again.",
        );
      }
      const { payer } = quote.wallet;
      const deadline = quoteDeadline(request);
      let envelope: string;
      if (method === "credit") {
        if (!consent || !credit?.ok) {
          throw new TotalisError("credit_unavailable", "Borrowing has not been approved.");
        }
        envelope = (
          await buildCreditPayment(network, request, credit.plan, payer, deadline)
        ).toXDR();
      } else {
        if (!quote.result.ok) {
          throw new TotalisError("insufficient_value", "This wallet cannot cover the payment.");
        }
        envelope = buildPayment(network, request, quote.result.plan, payer, deadline).toXDR();
      }
      const transaction = await wallet.sign(envelope);
      setStage("submitting");
      try {
        const outcome = await postJson<{ receipt?: PaymentReceipt }>("/api/submit", {
          request: token,
          transaction,
        });
        if (outcome.receipt) return settle(outcome.receipt);
      } catch (cause) {
        const unknown = cause instanceof TotalisError && cause.code === "network_unavailable";
        if (!unknown) throw cause;
      }
      setStage("confirming");
      settle(await outcomeFromLedger(network, request, deadline));
    } catch (cause) {
      if (cause instanceof TotalisError && cause.code === "already_paid") {
        const found = await findPayment(network, request).catch(() => null);
        if (found?.status === "paid") return settle(found.receipt);
      }
      setError(errorMessage(cause));
      setStage("review");
      void refresh(wallet.address).catch(() => undefined);
      void loadCredit(wallet.address);
    } finally {
      busy.current = false;
    }
  }, [
    consent,
    credit,
    loadCredit,
    method,
    network,
    quote,
    refresh,
    request,
    settle,
    token,
    wallet,
  ]);

  return {
    network,
    amount,
    id: requestId(request),
    stage,
    wallet,
    quote,
    credit,
    creditMarket,
    excluded,
    method,
    consent,
    receipt,
    error,
    connect,
    practice,
    disconnect,
    toggleAsset,
    choose,
    setConsent,
    pay,
  };
}

/**
 * Resolves a payment whose submission we lost track of. Stellar refuses a transaction once its
 * time limit has passed, so a ledger read after that moment is final either way.
 */
async function outcomeFromLedger(
  network: NetworkConfig,
  request: PaymentRequest,
  deadline: number,
): Promise<PaymentReceipt> {
  for (;;) {
    const final = Date.now() > deadline * 1000 + LEDGER_MARGIN_MS;
    const found = await findPayment(network, request).catch(() => null);
    if (found?.status === "paid") return found.receipt;
    if (found && final) {
      throw new TotalisError(
        "quote_expired",
        "The payment did not reach the network in time. Nothing was exchanged or paid.",
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
}

export type Checkout = ReturnType<typeof useCheckout>;

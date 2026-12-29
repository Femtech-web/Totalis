"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  assertCanReceive,
  assertRemoteCanReceive,
  buildConversion,
  buildCreditPayment,
  buildPayment,
  buildRemotePayment,
  findPayment,
  isExpired,
  isRemote,
  isRemoteQuote,
  loadDeliveryFee,
  loadMarket,
  loadWallet,
  NETWORKS,
  parseAmount,
  parseRemoteAccount,
  planCredit,
  quoteDeadline,
  quoteFrom,
  quoteRemote,
  requestId,
  TotalisError,
  trackRemotePayment,
  type AssetId,
  type SupportedAsset,
  type CreditMarket,
  type CreditResult,
  type MarketSnapshot,
  type PaymentReceipt,
  type PaymentRequest,
  type Quote,
  type RemoteQuote,
  type RemoteReceipt,
  type Stroops,
  type Wallet,
} from "@totalis/core";
import { postJson } from "@/lib/api";
import { isInvestment } from "@/lib/assets";
import { errorMessage } from "@/lib/format";
import { loadService, type ServiceStatus } from "@/lib/service";
import {
  connectWallet,
  openPracticeWallet,
  type ConnectedWallet,
  type PracticeProfile,
} from "@/lib/wallet";

export type Method = "balances" | "credit";
/** A payment to another chain can need a conversion approved before the payment itself. */
export type Step = "convert" | "pay";
export type Stage =
  | "connect"
  | "connecting"
  | "quoting"
  | "review"
  | "signing"
  | "submitting"
  | "confirming"
  | "bridging"
  | "paid"
  | "expired"
  | "blocked";

interface Funds {
  wallet: Wallet;
  market: MarketSnapshot;
  /** Circle's charge for delivering to another chain. Null for a merchant on Stellar. */
  deliveryFee: Stroops | null;
}

const REFRESH_MS = 40_000;
const STALE_MS = 50_000;
const LEDGER_MARGIN_MS = 15_000;

export function useCheckout(request: PaymentRequest, token: string) {
  const network = NETWORKS[request.network];
  const amount = parseAmount(request.amount);
  const remote = isRemote(request.to);
  const [stage, setStage] = useState<Stage>("connect");
  const [step, setStep] = useState<Step>("pay");
  /** Fixed when the customer presses pay, because converting changes the quote itself. */
  const [twoApprovals, setTwoApprovals] = useState(false);
  const [service, setService] = useState<ServiceStatus | null>(null);
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [funds, setFunds] = useState<Funds | null>(null);
  const [creditMarket, setCreditMarket] = useState<CreditMarket | null>(null);
  const [excluded, setExcluded] = useState<ReadonlySet<AssetId>>(new Set());
  /** Investments are only ever sold after the customer has said so. */
  const [selling, setSelling] = useState<ReadonlySet<AssetId>>(new Set());
  const [method, setMethod] = useState<Method>("balances");
  const [consent, setConsent] = useState(false);
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [delivery, setDelivery] = useState<RemoteReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const price = useCallback(
    ({ wallet: owned, market, deliveryFee }: Funds, sellAll = false): Quote | RemoteQuote => {
      const kept = owned.holdings
        .filter(({ asset }) => isInvestment(asset) && !sellAll && !selling.has(asset.id))
        .map(({ asset }) => asset.id);
      const options = { excluded: new Set([...excluded, ...kept]), sponsored: true };
      return deliveryFee === null
        ? quoteFrom(network, owned, market, request.asset, amount, options)
        : quoteRemote(network, owned, market, request, deliveryFee, options);
    },
    [amount, excluded, network, request, selling],
  );

  const quote = useMemo(() => (funds ? price(funds) : null), [funds, price]);
  /** True when the only thing missing is permission to sell an investment. */
  const needsSale = useMemo(
    () => (funds && quote && !quote.result.ok ? price(funds, true).result.ok : false),
    [funds, price, quote],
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

  const follow = useCallback((progress: RemoteReceipt) => {
    setDelivery(progress);
    setError(null);
    setStage(progress.stage === "settled" ? "paid" : "bridging");
  }, []);

  const assertMerchant = useCallback(
    () =>
      remote
        ? assertRemoteCanReceive(parseRemoteAccount(network.bridge.chains, request.to))
        : assertCanReceive(network, request.to, request.asset, amount),
    [amount, network, remote, request.asset, request.to],
  );

  useEffect(() => {
    let active = true;
    void loadService(network.name).then((status) => active && setService(status));
    const resume = remote
      ? trackRemotePayment(network, request).then((progress) => {
          if (progress && active) follow(progress);
          return progress !== null;
        })
      : findPayment(network, request).then((found) => {
          if (found.status === "paid" && active) settle(found.receipt);
          return found.status === "paid";
        });
    void resume
      .then((paid) => {
        if (active && !paid && isExpired(request)) setStage("expired");
      })
      .catch(() => undefined);
    void assertMerchant().catch((cause: unknown) => {
      if (!active || !(cause instanceof TotalisError)) return;
      if (cause.code === "merchant_cannot_receive") {
        setStage((current) => (current === "connect" ? "blocked" : current));
      }
    });
    return () => {
      active = false;
    };
  }, [assertMerchant, follow, network, remote, request, settle]);

  const departure = delivery?.source.hash;
  useEffect(() => {
    if (stage !== "bridging" || !departure) return;
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const progress = await trackRemotePayment(network, request, departure).catch(() => null);
      if (progress) setDelivery(progress);
      if (progress?.stage === "settled") return setStage("paid");
      timer = setTimeout(() => void poll(), Date.now() - started < 60_000 ? 2_000 : 10_000);
    };
    timer = setTimeout(() => void poll(), 2_000);
    return () => clearTimeout(timer);
  }, [departure, network, request, stage]);

  const refresh = useCallback(
    async (address: string): Promise<Funds> => {
      const owned = await loadWallet(network, address);
      const assets = new Set([
        ...owned.holdings.map(({ asset }) => asset.id),
        ...owned.claimables.map(({ asset }) => asset.id),
      ]);
      const [market, fee] = await Promise.all([
        loadMarket(network, [...assets], request.asset),
        remote ? loadDeliveryFee(network, request) : null,
      ]);
      const next = { wallet: owned, market, deliveryFee: fee };
      setFunds((current) => {
        const quoted = current?.deliveryFee;
        // The fee follows Base's gas price. A small rise must not undo a finished conversion.
        if (fee !== null && quoted && quoted * 110n >= fee * 100n) next.deliveryFee = quoted;
        return next;
      });
      return next;
    },
    [network, remote, request],
  );

  const loadCredit = useCallback(
    async (address: string) => {
      const pool = network.lendingPools[0];
      if (!pool || !network.settlementContract || remote) return;
      try {
        const { loadCreditMarket } = await import("@totalis/core/credit-market");
        setCreditMarket(await loadCreditMarket(network, pool, address, request.asset));
      } catch {
        setCreditMarket(null);
      }
    },
    [network, remote, request.asset],
  );

  const open = useCallback(
    async (connect: () => Promise<ConnectedWallet>) => {
      setError(null);
      setStage("connecting");
      try {
        await assertMerchant();
        const connected = await connect();
        if (network.access === "pilot") {
          const { invited } = await loadService(network.name, connected.address);
          if (invited === false) {
            throw new TotalisError(
              "sponsorship_denied",
              "This wallet is not in the mainnet pilot. Nothing was charged.",
            );
          }
        }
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
    [assertMerchant, loadCredit, network, refresh],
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
    setSelling(new Set());
    setMethod("balances");
    setConsent(false);
    setError(null);
    setStage("connect");
  }, [wallet]);

  useEffect(() => {
    if (stage !== "review" || !wallet) return;
    let refreshed = Date.now();
    const update = () => {
      const due = Date.now() - refreshed >= REFRESH_MS;
      if (!due || document.visibilityState !== "visible" || busy.current) return;
      refreshed = Date.now();
      void refresh(wallet.address).catch(() => undefined);
    };
    const timer = setInterval(update, 5_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [refresh, stage, wallet]);

  const toggleAsset = useCallback((asset: SupportedAsset) => {
    const change = (current: ReadonlySet<AssetId>) => {
      const next = new Set(current);
      if (!next.delete(asset.id)) next.add(asset.id);
      return next;
    };
    if (isInvestment(asset)) setSelling(change);
    else setExcluded(change);
  }, []);

  const choose = useCallback((next: Method) => {
    setMethod(next);
    setConsent(false);
  }, []);

  const send = useCallback(
    (transaction: string, converting = false) =>
      postJson<{ hash: string; receipt?: PaymentReceipt }>("/api/submit", {
        request: token,
        transaction,
        ...(converting ? { step: "convert" } : {}),
      }),
    [token],
  );

  /** From balances or credit, to a merchant on Stellar. One approval. */
  const payHere = useCallback(
    async (owner: ConnectedWallet, current: Quote, sponsor: string) => {
      const { payer } = current.wallet;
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
        if (!current.result.ok) {
          throw new TotalisError("insufficient_value", "This wallet cannot cover the payment.");
        }
        envelope = buildPayment(network, request, current.result.plan, payer, {
          deadline,
          sponsor,
        }).toXDR();
      }
      const transaction = await owner.sign(envelope);
      setStage("submitting");
      try {
        const outcome = await send(transaction);
        if (outcome.receipt) return settle(outcome.receipt);
      } catch (cause) {
        if (!isUnknown(cause)) throw cause;
      }
      setStage("confirming");
      settle(
        await untilFinal(deadline, async () => {
          const found = await findPayment(network, request);
          return found.status === "paid" ? found.receipt : null;
        }),
      );
    },
    [consent, credit, method, network, request, send, settle],
  );

  /** To a merchant on another chain: convert first if needed, then pay. */
  const payAcross = useCallback(
    async (owner: ConnectedWallet, start: RemoteQuote) => {
      let current = start;
      if (!current.result.ok) {
        throw new TotalisError("insufficient_value", "This wallet cannot cover the payment.");
      }
      if (current.approvals === 2) {
        const conversion = buildConversion(
          network,
          request,
          current.result.plan,
          current.wallet.payer,
          { needsTrustline: current.needsTrustline },
        );
        const signed = await owner.sign(conversion.toXDR());
        setStage("submitting");
        await send(signed, true);
        const funded = await refresh(owner.address);
        current = price({ ...funded, deliveryFee: start.deliveryFee }) as RemoteQuote;
        if (!current.result.ok || current.approvals === 2) {
          throw new TotalisError(
            "quote_expired",
            "Your USDC is ready in your wallet, but the payment changed. Check it and continue.",
          );
        }
        setStep("pay");
        setStage("signing");
      }
      const deadline = quoteDeadline(request);
      let signed: string;
      try {
        const payment = await buildRemotePayment(
          network,
          request,
          current.deliveryFee,
          current.wallet.payer,
          deadline,
        );
        signed = await owner.sign(payment.toXDR());
      } catch (cause) {
        if (start.approvals === 1 || isPaid(cause)) throw cause;
        throw new TotalisError(
          "quote_expired",
          "The merchant has not been paid. The first step did go through, so your money is now USDC in your own wallet. Continue whenever you are ready.",
          { cause },
        );
      }
      setStage("submitting");
      let hash: string | undefined;
      try {
        ({ hash } = await send(signed));
      } catch (cause) {
        if (!isUnknown(cause)) throw cause;
        setStage("confirming");
      }
      follow(await untilFinal(deadline, () => trackRemotePayment(network, request, hash)));
    },
    [follow, network, price, refresh, request, send],
  );

  const pay = useCallback(async () => {
    if (!wallet || !quote || busy.current) return;
    busy.current = true;
    setError(null);
    const twice = isRemoteQuote(quote) && quote.approvals === 2;
    setTwoApprovals(twice);
    setStep(twice ? "convert" : "pay");
    setStage("signing");
    try {
      if (!service?.sponsor || service.closed) {
        throw new TotalisError("payments_paused", service?.closed ?? "Payments are not open yet.");
      }
      if (Date.now() - quote.market.takenAt > STALE_MS) {
        await refresh(wallet.address);
        throw new TotalisError(
          "quote_expired",
          "The prices were out of date, so we refreshed them. Check the amounts and pay again.",
        );
      }
      if (isRemoteQuote(quote)) await payAcross(wallet, quote);
      else await payHere(wallet, quote, service.sponsor);
    } catch (cause) {
      if (isPaid(cause)) {
        if (remote) {
          const progress = await trackRemotePayment(network, request).catch(() => null);
          if (progress) return follow(progress);
        } else {
          const found = await findPayment(network, request).catch(() => null);
          if (found?.status === "paid") return settle(found.receipt);
        }
      }
      setError(errorMessage(cause));
      setStage("review");
      void refresh(wallet.address).catch(() => undefined);
      void loadCredit(wallet.address);
    } finally {
      busy.current = false;
    }
  }, [
    follow,
    loadCredit,
    network,
    payAcross,
    payHere,
    quote,
    refresh,
    remote,
    request,
    service,
    settle,
    wallet,
  ]);

  return {
    network,
    service,
    amount,
    id: requestId(request),
    remote: remote ? parseRemoteAccount(network.bridge.chains, request.to) : null,
    stage,
    step,
    twoApprovals,
    wallet,
    quote,
    needsSale,
    credit,
    creditMarket,
    excluded,
    selling,
    method,
    consent,
    receipt,
    delivery,
    error,
    connect,
    practice,
    disconnect,
    toggleAsset,
    choose,
    setConsent,
    pay,
    settle,
  };
}

const isPaid = (cause: unknown) => cause instanceof TotalisError && cause.code === "already_paid";

/** We lost touch with our own server, so the ledger has to say what happened. */
const isUnknown = (cause: unknown) =>
  cause instanceof TotalisError && cause.code === "network_unavailable";

/**
 * Resolves a payment whose submission we lost track of. Stellar refuses a transaction once its
 * time limit has passed, so a ledger read after that moment is final either way.
 */
async function untilFinal<T>(deadline: number, look: () => Promise<T | null>): Promise<T> {
  for (;;) {
    const final = Date.now() > deadline * 1000 + LEDGER_MARGIN_MS;
    let answered = true;
    const found = await look().catch(() => {
      answered = false;
      return null;
    });
    if (found) return found;
    if (answered && final) {
      throw new TotalisError(
        "quote_expired",
        "The payment did not reach the network in time. Nothing was paid.",
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
}

export type Checkout = ReturnType<typeof useCheckout>;

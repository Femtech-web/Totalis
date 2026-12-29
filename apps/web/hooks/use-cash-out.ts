"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Transaction } from "@stellar/stellar-sdk";
import {
  assetCode,
  BASE_RESERVE,
  buildCashOutPayment,
  buildPurchase,
  findCashOutPayment,
  isFairPurchase,
  listCashOuts,
  loadAnchor,
  loadCashOut,
  loadMarket,
  loadWallet,
  NATIVE,
  NETWORKS,
  parseAmount,
  parsePositiveAmount,
  PAYOUT_PROVIDERS,
  planPurchase,
  signInToAnchor,
  startCashOut,
  submitClassic,
  TotalisError,
  type Anchor,
  type CashOut,
  type NetworkName,
  type Payer,
  type Purchase,
  type Stroops,
} from "@totalis/core";
import { errorMessage, percent } from "@/lib/format";
import { MOST_LOSS } from "@/lib/payout";
import { loadService, NOT_INVITED } from "@/lib/service";
import {
  connectWallet,
  openPracticeWallet,
  readTransaction,
  type ConnectedWallet,
} from "@/lib/wallet";

const POLL_MS = 3_000;
const REPRICE_MS = 20_000;
/** For a few network fees, on top of what a new trustline locks. */
const FEE_ROOM = BASE_RESERVE / 5n;

export type Busy = "connecting" | "signing-in" | "opening" | "buying" | "sending" | null;

interface Funds {
  payer: Payer;
  usdc: Stroops;
  xlm: Stroops;
  /** What the provider takes. */
  token: Stroops;
  /** Whether the account can hold it yet. */
  accepts: boolean;
}

/**
 * One cash out, driven by what the provider reports. The provider's own record is the state, so
 * signing in again on any device finds it where it was.
 */
export function useCashOut(name: NetworkName) {
  const network = NETWORKS[name];
  const provider = PAYOUT_PROVIDERS.find((item) => item.network === name)!;
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [funds, setFunds] = useState<Funds | null>(null);
  /** The most a withdrawal may be worth in USDC, during a pilot. */
  const [maximum, setMaximum] = useState<Stroops | null>(null);
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [bought, setBought] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [cashOut, setCashOut] = useState<CashOut | null>(null);
  /** The provider's form, for browsers that blocked the window. */
  const [formUrl, setFormUrl] = useState<string | null>(null);
  const [payment, setPayment] = useState<string | null>(null);
  const [unfinished, setUnfinished] = useState<CashOut[]>([]);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const popup = useRef<Window | null>(null);

  useEffect(() => {
    void loadAnchor(network, provider)
      .then(setAnchor)
      .catch((cause: unknown) => setError(plain(cause)));
  }, [network, provider]);

  const readFunds = useCallback(
    async (address: string): Promise<Funds> => {
      const { holdings, payer } = await loadWallet(network, address);
      const held = (id: string) => holdings.find(({ asset }) => asset.id === id);
      const next = {
        payer,
        usdc: held(network.circleUsdc)?.spendable ?? 0n,
        xlm: held(NATIVE)?.spendable ?? 0n,
        token: held(provider.asset)?.spendable ?? 0n,
        accepts: held(provider.asset) !== undefined,
      };
      setFunds(next);
      return next;
    },
    [network, provider],
  );

  /** What buying this much of the provider's token costs now. Null when it takes USDC itself. */
  const price = useCallback(
    async (amount: Stroops): Promise<Purchase | null> => {
      const { hubs, asset } = provider;
      if (!hubs) return null;
      const market = await loadMarket({ ...network, hubs }, [network.circleUsdc], asset);
      const found = planPurchase(market, network.circleUsdc, asset, amount, hubs);
      if (!found) {
        throw new TotalisError("payout_unavailable", `Nobody is selling that much naira now.`);
      }
      return found;
    },
    [network, provider],
  );

  /** Refuses before the merchant gives any details, rather than after. */
  const assertAffordable = useCallback(
    async (amount: Stroops, held: Funds) => {
      const symbol = assetCode(provider.asset);
      const missing = amount - held.token;
      const refuse = (message: string): never => {
        throw new TotalisError("insufficient_value", message);
      };
      if (!provider.hubs) {
        if (missing > 0n) refuse("That is more than this account holds.");
        return;
      }
      const whole = (await price(amount))!;
      if (maximum !== null && whole.expected > maximum) {
        refuse(`Withdrawals are limited to ${Number(maximum) / 1e7} USDC for now.`);
      }
      if (missing <= 0n) return;
      const needed = held.token > 0n ? (await price(missing))! : whole;
      if (!isFairPurchase(needed)) {
        refuse(
          `Buying that much ${symbol} would lose ${percent(needed.loss, 2)} to a thin market. We stop at ${percent(MOST_LOSS, 0)}. Try again later.`,
        );
      }
      if (needed.limit > held.usdc) {
        refuse(
          `It takes up to ${(Number(needed.limit) / 1e7).toFixed(2)} USDC, and this account holds ${(Number(held.usdc) / 1e7).toFixed(2)}.`,
        );
      }
      if (held.xlm < FEE_ROOM + (held.accepts ? 0n : BASE_RESERVE)) {
        refuse(`Keep about 1 XLM spare in this account, so it can hold ${symbol} and pay fees.`);
      }
    },
    [maximum, price, provider],
  );

  const connect = useCallback(
    async (practice: boolean) => {
      setError(null);
      setBusy("connecting");
      try {
        const connected = await (practice ? openPracticeWallet("shop") : connectWallet(network));
        if (network.access === "pilot") {
          const service = await loadService(network.name, [connected.address]);
          if (service.closed || !service.invited || !service.pilot) {
            throw new TotalisError("sponsorship_denied", service.closed ?? NOT_INVITED);
          }
          setMaximum(parseAmount(service.pilot.maximum));
        }
        await readFunds(connected.address);
        setWallet(connected);
      } catch (cause) {
        setError(plain(cause));
      } finally {
        setBusy(null);
      }
    },
    [network, readFunds],
  );

  const start = useCallback(
    async (input: string) => {
      if (!wallet || !anchor) return;
      setError(null);
      // Browsers only allow a window that opens during the click itself.
      popup.current = window.open("about:blank", "totalis-payout", "popup,width=520,height=760");
      try {
        const amount = parsePositiveAmount(input.trim());
        await assertAffordable(amount, await readFunds(wallet.address));
        let session = token;
        if (!session) {
          setBusy("signing-in");
          session = await signInToAnchor(network, anchor, wallet.address, (envelope) =>
            wallet.sign(envelope),
          );
          setToken(session);
          const open = (await listCashOuts(anchor, session)).filter(
            ({ stage, status }) =>
              stage === "ready" || stage === "processing" || status === "pending_user",
          );
          if (open.length) {
            popup.current?.close();
            setUnfinished(open);
            return;
          }
        }
        setBusy("opening");
        const { id, url } = await startCashOut(anchor, session, wallet.address, amount);
        setFormUrl(url);
        setPayment(null);
        setBought(null);
        setCashOut(await loadCashOut(anchor, session, id));
        popup.current?.location.replace(url);
      } catch (cause) {
        popup.current?.close();
        setError(plain(cause));
      } finally {
        setBusy(null);
      }
    },
    [anchor, assertAffordable, network, readFunds, token, wallet],
  );

  const resume = useCallback(
    async (item: CashOut) => {
      if (!wallet || !anchor) return;
      setUnfinished([]);
      setFormUrl(null);
      setPayment(await findCashOutPayment(network, anchor, item, wallet.address).catch(() => null));
      setCashOut(item);
    },
    [anchor, network, wallet],
  );

  const id = cashOut?.id;
  const over =
    cashOut?.stage === "completed" || cashOut?.stage === "returned" || cashOut?.stage === "failed";
  useEffect(() => {
    if (!id || !anchor || !token || over) return;
    const timer = setInterval(() => {
      void loadCashOut(anchor, token, id)
        .then((next) => {
          setCashOut(next);
          if (next.stage !== "incomplete") popup.current?.close();
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [anchor, id, over, token]);

  // Bought only now, when the provider has accepted the merchant and named the exact amount.
  const needed = cashOut?.stage === "ready" && cashOut.amountIn ? cashOut.amountIn : null;
  const short =
    provider.hubs && needed && funds && !payment ? parseAmount(needed) - funds.token : 0n;
  useEffect(() => {
    if (short <= 0n) return setPurchase(null);
    const refresh = () =>
      void price(short)
        .then(setPurchase)
        .catch((cause: unknown) => setError(plain(cause)));
    refresh();
    const timer = setInterval(refresh, REPRICE_MS);
    return () => clearInterval(timer);
  }, [price, short]);

  const approve = useCallback(
    async (transaction: Transaction) => {
      const signed = await wallet!.sign(transaction.toXDR());
      const deadline = Number(transaction.timeBounds!.maxTime);
      return (await submitClassic(network, readTransaction(network, signed), deadline)).hash;
    },
    [network, wallet],
  );

  const buy = useCallback(async () => {
    if (!wallet || !purchase || !needed) return;
    setError(null);
    setBusy("buying");
    try {
      const held = await readFunds(wallet.address);
      // An earlier purchase may have gone through after its answer was lost.
      const missing = parseAmount(needed) - held.token;
      if (missing <= 0n) return;
      const latest = await price(missing);
      if (!latest || latest.limit > purchase.limit) {
        setPurchase(latest);
        throw new TotalisError("price_moved", "The price moved. Check the new one, then approve.");
      }
      if (maximum !== null && latest.expected > maximum) {
        throw new TotalisError("payout_unavailable", "That is above the current limit.");
      }
      setBought(
        await approve(buildPurchase(network, latest, held.payer, { openTrustline: !held.accepts })),
      );
      await readFunds(wallet.address);
    } catch (cause) {
      setError(plain(cause));
    } finally {
      setBusy(null);
    }
  }, [approve, maximum, needed, network, price, purchase, readFunds, wallet]);

  const send = useCallback(async () => {
    if (!wallet || !anchor || !token || !cashOut?.amountIn) return;
    // What the merchant sees on the button. The provider's figure is read again and must match.
    const approved = parsePositiveAmount(cashOut.amountIn);
    setError(null);
    setBusy("sending");
    try {
      const latest = await loadCashOut(anchor, token, cashOut.id);
      const earlier = await findCashOutPayment(network, anchor, latest, wallet.address);
      if (earlier) return setPayment(earlier);
      const { payer } = await readFunds(wallet.address);
      setPayment(await approve(buildCashOutPayment(network, anchor, latest, payer, approved)));
      void readFunds(wallet.address).catch(() => undefined);
    } catch (cause) {
      setError(plain(cause));
    } finally {
      setBusy(null);
    }
  }, [anchor, approve, cashOut, network, readFunds, token, wallet]);

  const reset = useCallback(() => {
    setCashOut(null);
    setFormUrl(null);
    setPayment(null);
    setBought(null);
    setError(null);
  }, []);

  return {
    network,
    provider,
    anchor,
    wallet,
    funds,
    purchase,
    bought,
    /** Whether the provider's token still has to be bought before it can be sent. */
    mustBuy: short > 0n,
    cashOut,
    formUrl,
    payment,
    unfinished,
    busy,
    error,
    connect,
    start,
    resume,
    buy,
    send,
    reset,
  };
}

const plain = (cause: unknown) =>
  errorMessage(cause).replace(" Nothing was exchanged or paid.", " Nothing was sent.");

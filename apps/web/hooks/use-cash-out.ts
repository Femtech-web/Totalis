"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildCashOutPayment,
  findCashOutPayment,
  listCashOuts,
  loadAnchor,
  loadCashOut,
  loadWallet,
  NETWORKS,
  parsePositiveAmount,
  PAYOUT_PROVIDERS,
  signInToAnchor,
  startCashOut,
  submitClassic,
  TotalisError,
  type Anchor,
  type CashOut,
  type NetworkName,
  type Stroops,
} from "@totalis/core";
import { errorMessage } from "@/lib/format";
import { loadService } from "@/lib/service";
import {
  connectWallet,
  openPracticeWallet,
  readTransaction,
  type ConnectedWallet,
} from "@/lib/wallet";

const POLL_MS = 3_000;

export type Busy = "connecting" | "signing-in" | "opening" | "sending" | null;

/**
 * One cash out, driven by what the provider reports. The provider's own record is the state, so
 * signing in again on any device finds it where it was.
 */
export function useCashOut(name: NetworkName) {
  const network = NETWORKS[name];
  const provider = PAYOUT_PROVIDERS.find((item) => item.network === name)!;
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [balance, setBalance] = useState<Stroops | null>(null);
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

  const readBalance = useCallback(
    async (address: string) => {
      const { holdings } = await loadWallet(network, address);
      const held = holdings.find(({ asset }) => asset.id === provider.asset);
      setBalance(held?.spendable ?? 0n);
    },
    [network, provider],
  );

  const connect = useCallback(
    async (practice: boolean) => {
      setError(null);
      setBusy("connecting");
      try {
        const connected = await (practice ? openPracticeWallet("shop") : connectWallet(network));
        if (network.access === "pilot") {
          const { closed, invited } = await loadService(network.name, connected.address);
          if (closed || !invited) {
            throw new TotalisError(
              "sponsorship_denied",
              closed ?? "This account is not in the mainnet pilot.",
            );
          }
        }
        await readBalance(connected.address);
        setWallet(connected);
      } catch (cause) {
        setError(plain(cause));
      } finally {
        setBusy(null);
      }
    },
    [network, readBalance],
  );

  const start = useCallback(
    async (input: string) => {
      if (!wallet || !anchor) return;
      setError(null);
      // Browsers only allow a window that opens during the click itself.
      popup.current = window.open("about:blank", "totalis-payout", "popup,width=520,height=760");
      try {
        const amount = parsePositiveAmount(input.trim());
        if (balance !== null && amount > balance) {
          throw new TotalisError("insufficient_value", "That is more than this account holds.");
        }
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
        setCashOut(await loadCashOut(anchor, session, id));
        popup.current?.location.replace(url);
      } catch (cause) {
        popup.current?.close();
        setError(plain(cause));
      } finally {
        setBusy(null);
      }
    },
    [anchor, balance, network, token, wallet],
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
      const { payer } = await loadWallet(network, wallet.address);
      const transaction = buildCashOutPayment(network, anchor, latest, payer, approved);
      const signed = await wallet.sign(transaction.toXDR());
      const deadline = Number(transaction.timeBounds!.maxTime);
      const { hash } = await submitClassic(network, readTransaction(network, signed), deadline);
      setPayment(hash);
      void readBalance(wallet.address).catch(() => undefined);
    } catch (cause) {
      setError(plain(cause));
    } finally {
      setBusy(null);
    }
  }, [anchor, cashOut, network, readBalance, token, wallet]);

  const reset = useCallback(() => {
    setCashOut(null);
    setFormUrl(null);
    setPayment(null);
    setError(null);
  }, []);

  return {
    network,
    provider,
    anchor,
    wallet,
    balance,
    cashOut,
    formUrl,
    payment,
    unfinished,
    busy,
    error,
    connect,
    start,
    resume,
    send,
    reset,
  };
}

const plain = (cause: unknown) =>
  errorMessage(cause).replace(" Nothing was exchanged or paid.", " Nothing was sent.");

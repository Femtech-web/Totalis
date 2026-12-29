"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BLEND_TESTNET_USDC,
  borrowingCapacity,
  loadAccount,
  loadMarket,
  loadWallet,
  NETWORKS,
  parsePositiveAmount,
  TotalisError,
  type BorrowingCapacity,
  type MarketSnapshot,
  type NetworkConfig,
  type NetworkName,
  type Wallet,
} from "@totalis/core";
import { exampleWallet } from "@/lib/examples";
import { errorMessage } from "@/lib/format";
import { useNetwork } from "@/lib/network";
import { describePower } from "@/lib/power";
import { connectWallet } from "@/lib/wallet";

export type Source = "wallet" | "address" | "example";

interface Reading {
  network: NetworkName;
  source: Source;
  wallet: Wallet;
  market: MarketSnapshot;
}

export type Borrowing =
  | { state: "checking" }
  /** Pools that would accept this wallet's assets, none of which is lending. */
  | { state: "closed"; pools: string[] }
  | { state: "open"; pool: string; asset: string; capacity: BorrowingCapacity }
  | { state: "unknown" };

/** The dollar the lending pools of this network lend. */
const lent = (network: NetworkConfig) =>
  network.name === "testnet" ? BLEND_TESTNET_USDC : network.circleUsdc;

export function usePower() {
  const name = useNetwork();
  const network = NETWORKS[name];
  const [amount, setAmount] = useState("10");
  const [busy, setBusy] = useState<Source | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The other network, when the address turned out to live there. */
  const [elsewhere, setElsewhere] = useState<NetworkName | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [borrowing, setBorrowing] = useState<Borrowing>({ state: "checking" });
  const latest = useRef(0);
  const current = reading?.network === name ? reading : null;

  const read = useCallback(
    async (source: Source, find: () => Promise<Wallet>) => {
      const turn = ++latest.current;
      setError(null);
      setElsewhere(null);
      setReading(null);
      setBorrowing({ state: "checking" });
      setBusy(source);
      try {
        const wallet = await find();
        const assets = new Set([
          ...wallet.holdings.map(({ asset }) => asset.id),
          ...wallet.claimables.map(({ asset }) => asset.id),
        ]);
        const market = await loadMarket(network, [...assets], network.circleUsdc);
        if (turn !== latest.current) return;
        setReading({ network: network.name, source, wallet, market });
        const answer = await readBorrowing(network, wallet).catch(
          (): Borrowing => ({ state: "unknown" }),
        );
        if (turn === latest.current) setBorrowing(answer);
      } catch (cause) {
        if (turn === latest.current) {
          setError(errorMessage(cause).replace(" Nothing was exchanged or paid.", ""));
        }
      } finally {
        if (turn === latest.current) setBusy(null);
      }
    },
    [network],
  );

  const open = useCallback(
    async (address: string) => {
      try {
        return await loadWallet(network, address);
      } catch (cause) {
        if (cause instanceof TotalisError && cause.code === "account_not_found") {
          const other = NETWORKS[name === "testnet" ? "mainnet" : "testnet"];
          const found = await loadAccount(other, address).catch(() => null);
          if (found) setElsewhere(other.name);
          throw new Error(
            found
              ? `This account is on ${other.name}, not on ${name}.`
              : `No account with this address exists on ${name} yet.`,
            { cause },
          );
        }
        throw cause;
      }
    },
    [name, network],
  );

  const checkAddress = useCallback(
    (address: string) => read("address", () => open(address)),
    [open, read],
  );
  const checkMine = useCallback(
    (onAddress: (address: string) => void) =>
      read("wallet", async () => {
        const { address } = await connectWallet(network);
        onAddress(address);
        return open(address);
      }),
    [network, open, read],
  );
  const checkExample = useCallback(
    () => read("example", async () => exampleWallet(network.name)),
    [network, read],
  );

  useEffect(() => {
    setError(null);
    setElsewhere(null);
  }, [name]);

  const power = useMemo(() => {
    if (!current) return null;
    try {
      const due = parsePositiveAmount(amount.trim());
      const { wallet, market } = current;
      return describePower(network, wallet, market, network.circleUsdc, due);
    } catch {
      return null;
    }
  }, [amount, current, network]);

  return {
    network,
    amount,
    setAmount,
    busy,
    error,
    elsewhere,
    source: current?.source ?? null,
    unlisted: current?.wallet.unlisted ?? 0,
    power,
    borrowing,
    checkAddress,
    checkMine,
    checkExample,
  };
}

async function readBorrowing(network: NetworkConfig, wallet: Wallet): Promise<Borrowing> {
  const { loadCreditMarket } = await import("@totalis/core/credit-market");
  const asset = lent(network);
  const address = wallet.payer.address || null;
  const markets = await Promise.all(
    network.lendingPools.map((pool) => loadCreditMarket(network, pool, address, asset)),
  );
  const sources = wallet.holdings.map(({ asset: { id }, spendable }) => ({ asset: id, spendable }));
  for (const market of markets) {
    const capacity = network.settlementContract && borrowingCapacity(market, sources, asset);
    if (capacity) return { state: "open", pool: market.pool.name, asset, capacity };
  }
  return { state: "closed", pools: markets.map(({ pool }) => pool.name) };
}

export type PowerState = ReturnType<typeof usePower>;

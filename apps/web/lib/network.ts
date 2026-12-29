"use client";

import { useSyncExternalStore } from "react";
import type { NetworkName } from "@totalis/core";
import { NETWORK_KEY } from "./theme";

const root = () => document.documentElement;

function subscribe(changed: () => void): () => void {
  const observer = new MutationObserver(changed);
  observer.observe(root(), { attributeFilter: ["data-network"] });
  return () => observer.disconnect();
}
const read = (): NetworkName => (root().dataset.network === "mainnet" ? "mainnet" : "testnet");

/** The network a visitor is looking at. Testnet until they choose otherwise. */
export function useNetwork(): NetworkName {
  return useSyncExternalStore(subscribe, read, () => "testnet");
}

export function setNetwork(name: NetworkName): void {
  root().dataset.network = name;
  try {
    localStorage.setItem(NETWORK_KEY, name);
  } catch {
    // Private browsing can refuse storage. The choice then lasts until the page closes.
  }
}

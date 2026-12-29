"use client";

import { useSyncExternalStore } from "react";
import { decodeRequest, type NetworkName } from "@totalis/core";

const KEY = "totalis:requests";
const MOST = 30;

/** A payment link made in this browser. The token is the whole request, so nothing else is kept. */
export interface SavedRequest {
  token: string;
  createdAt: number;
}

const EMPTY: readonly SavedRequest[] = [];
const listeners = new Set<() => void>();
let known: { raw: string | null; list: readonly SavedRequest[] } = { raw: null, list: EMPTY };

export function parseSaved(raw: string | null): readonly SavedRequest[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return EMPTY;
    return (list as Partial<SavedRequest>[]).filter((item): item is SavedRequest => {
      if (typeof item?.token !== "string" || typeof item.createdAt !== "number") return false;
      try {
        return Boolean(decodeRequest(item.token));
      } catch {
        return false;
      }
    });
  } catch {
    return EMPTY;
  }
}

function read(): readonly SavedRequest[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return known.list;
  }
  if (raw !== known.raw) known = { raw, list: parseSaved(raw) };
  return known.list;
}

function write(list: readonly SavedRequest[]): void {
  const raw = JSON.stringify(list.slice(0, MOST));
  known = { raw, list: list.slice(0, MOST) };
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    // Storage is full or refused. The list then lasts until the page closes.
  }
  for (const changed of listeners) changed();
}

function subscribe(changed: () => void): () => void {
  listeners.add(changed);
  window.addEventListener("storage", changed);
  return () => {
    listeners.delete(changed);
    window.removeEventListener("storage", changed);
  };
}

export function useSavedRequests(network: NetworkName): readonly SavedRequest[] {
  const all = useSyncExternalStore(subscribe, read, () => EMPTY);
  return all.filter(({ token }) => decodeRequest(token).network === network);
}

export const saveRequest = (token: string) =>
  write([{ token, createdAt: Date.now() }, ...read().filter((item) => item.token !== token)]);

export const forgetRequest = (token: string) =>
  write(read().filter((item) => item.token !== token));

"use client";

import { useSyncExternalStore } from "react";

const never = () => () => undefined;

/** True where the system has its own share sheet, mostly phones. */
export const useCanShare = (): boolean =>
  useSyncExternalStore(
    never,
    () => typeof navigator.share === "function",
    () => false,
  );

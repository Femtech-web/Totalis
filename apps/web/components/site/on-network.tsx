import type { ReactNode } from "react";
import type { NetworkName } from "@totalis/core";

/** Both versions are in the page; the network the visitor chose decides which one shows. */
export function OnNetwork({ name, children }: { name: NetworkName; children: ReactNode }) {
  return (
    <div className={name === "mainnet" ? "hidden mainnet:block" : "mainnet:hidden"}>{children}</div>
  );
}

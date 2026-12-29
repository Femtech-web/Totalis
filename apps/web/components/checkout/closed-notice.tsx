import type { NetworkName } from "@totalis/core";
import { Notice } from "../ui/notice";

export function ClosedNotice({ network, reason }: { network: NetworkName; reason: string }) {
  return (
    <Notice
      title={
        network === "mainnet" ? "Payments are not open on mainnet" : "Payments are paused right now"
      }
    >
      {reason} You were not charged.
    </Notice>
  );
}

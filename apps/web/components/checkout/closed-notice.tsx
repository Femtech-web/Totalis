import type { NetworkName } from "@totalis/core";
import { Notice } from "../ui/notice";

export function ClosedNotice({ network, reason }: { network: NetworkName; reason: string }) {
  return (
    <Notice
      title={
        network === "mainnet" ? "This payment cannot be made yet" : "Payments are paused right now"
      }
    >
      {reason} You were not charged.
    </Notice>
  );
}

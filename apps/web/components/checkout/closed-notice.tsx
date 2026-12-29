import type { ServiceStatus } from "@/lib/service";
import { Notice } from "../ui/notice";

export function ClosedNotice({ service }: { service: ServiceStatus }) {
  return (
    <Notice
      title={
        service.network === "mainnet"
          ? "Payments are not open on mainnet"
          : "Payments are paused right now"
      }
    >
      {service.closed} You were not charged.
    </Notice>
  );
}

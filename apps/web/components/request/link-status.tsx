import type { LinkStatus } from "@/hooks/use-link-status";

const LABEL: Record<LinkStatus, string> = {
  checking: "Checking",
  open: "Not paid yet",
  in_transit: "On its way",
  paid: "Paid",
  expired: "Expired, not paid",
  unknown: "Could not check",
};

export function LinkStatusLabel({ status }: { status: LinkStatus }) {
  const mark =
    status === "paid"
      ? "bg-ink"
      : status === "in_transit"
        ? "animate-pulse-soft bg-blue"
        : "border border-steel";
  return (
    <span className="inline-flex items-center gap-2 text-[14px] whitespace-nowrap">
      <span aria-hidden="true" className={`size-2.5 ${mark}`} />
      {LABEL[status]}
    </span>
  );
}

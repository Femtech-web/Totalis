import type { Checkout } from "@/hooks/use-checkout";

export function ProgressStep({ checkout }: { checkout: Checkout }) {
  const { stage, wallet, method } = checkout;
  const steps = [
    {
      label: wallet?.practice ? "Approving with the practice wallet" : "Approve in your wallet",
      detail:
        method === "credit"
          ? "The lending pool has been asked first, so you will not sign a loan it would refuse."
          : "The amounts you see there are the limits you just reviewed.",
      state: stage === "signing" ? "active" : "done",
    },
    {
      label: "Waiting for the ledger",
      detail: "Stellar closes a ledger about every five seconds.",
      state: stage === "submitting" ? "active" : stage === "confirming" ? "done" : "waiting",
    },
    {
      label: "Checking the merchant was paid exactly",
      detail:
        "We lost the connection after you approved, so we are asking the ledger directly. Keep this page open. It can take three minutes to be certain.",
      state: stage === "confirming" ? "active" : "waiting",
    },
  ];
  return (
    <div role="status" className="py-4">
      <h2 className="text-[26px] font-medium tracking-[-0.03em]">Paying</h2>
      <ol className="mt-6 border-b border-line">
        {steps.map(({ label, detail, state }) => (
          <li
            key={label}
            className={`grid grid-cols-[20px_1fr] gap-4 border-t border-line py-4 ${state === "waiting" ? "text-steel" : ""}`}
          >
            <span
              aria-hidden="true"
              className={`mt-1 h-4 w-4 ${state === "done" ? "bg-ink" : state === "active" ? "animate-pulse-soft bg-blue" : "border border-mist"}`}
            />
            <span>
              <span className="block font-medium">{label}</span>
              {detail && state === "active" && (
                <span className="block text-[14px] text-slate">{detail}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

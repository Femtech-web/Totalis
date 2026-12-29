import type { Checkout } from "@/hooks/use-checkout";
import { Steps, type StepItem } from "../ui/steps";

export function ProgressStep({ checkout }: { checkout: Checkout }) {
  const { stage, step, twoApprovals, wallet, method, remote } = checkout;
  const approve = wallet?.practice
    ? "Approving with the practice wallet"
    : "Approve in your wallet";
  const chain = remote?.chain.name;
  const waiting: StepItem = {
    label: "Waiting for the ledger",
    ...(stage === "submitting" && { detail: "Stellar closes a ledger about every five seconds." }),
    state: stage === "submitting" ? "active" : stage === "confirming" ? "done" : "waiting",
  };
  const lost: StepItem = {
    label: "Checking the merchant was paid exactly",
    detail:
      "We lost the connection after you approved, so we are asking the ledger directly. Keep this page open. It can take three minutes to be certain.",
    state: stage === "confirming" ? "active" : "waiting",
  };

  const converting = step === "convert";
  const steps: StepItem[] = remote
    ? [
        ...(twoApprovals
          ? [
              {
                label: converting && stage === "signing" ? `${approve}: 1 of 2` : "Convert to USDC",
                ...(converting && {
                  detail: "Your balances become USDC in your own wallet. Nothing is sent yet.",
                }),
                state: converting ? ("active" as const) : ("done" as const),
              },
            ]
          : []),
        {
          label: `Send it to ${chain}`,
          ...(!converting && {
            detail:
              stage === "signing"
                ? "Approve the payment itself. Circle's bridge has been asked first."
                : "Waiting for Stellar to confirm it.",
          }),
          state: converting ? "waiting" : "active",
        },
        { label: `Arrives on ${chain}`, state: "waiting" },
      ]
    : [
        {
          label: approve,
          ...(stage === "signing" && {
            detail:
              method === "credit"
                ? "The lending pool has been asked first, so you will not sign a loan it would refuse."
                : "The amounts you see there are the limits you just reviewed.",
          }),
          state: stage === "signing" ? "active" : "done",
        },
        waiting,
        lost,
      ];
  return (
    <div role="status" className="py-4">
      <h2 className="mb-6 text-[26px] font-medium tracking-[-0.03em]">Paying</h2>
      <Steps items={steps} />
    </div>
  );
}

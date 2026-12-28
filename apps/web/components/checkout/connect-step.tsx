import type { Checkout } from "@/hooks/use-checkout";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";
import { PROFILES } from "./profiles";

export function ConnectStep({
  checkout,
  autoPractice,
}: {
  checkout: Checkout;
  autoPractice: boolean;
}) {
  const { stage, error, network } = checkout;
  const working = stage !== "connect";

  if (working) {
    return (
      <div className="py-10" role="status">
        <p className="text-[24px] font-medium tracking-[-0.02em]">
          {stage === "quoting"
            ? "Reading your balances"
            : autoPractice
              ? "Opening a practice wallet"
              : "Waiting for your wallet"}
        </p>
        <p className="mt-2 text-slate">
          {stage === "quoting"
            ? "Checking what each one is really worth right now."
            : autoPractice
              ? "Creating a Stellar testnet account and putting test money in it. About five seconds."
              : "Approve the connection to continue."}
        </p>
        <div aria-hidden="true" className="mt-8 h-14 border border-steel p-1">
          <span className="block h-full w-2/5 animate-pulse-soft bg-mist" />
        </div>
      </div>
    );
  }

  return (
    <div>
      <h2 className="text-[26px] font-medium tracking-[-0.03em]">Choose a wallet to pay from</h2>
      <p className="mt-2 max-w-[48ch] text-slate">
        Connecting only shows your balances. Nothing moves until you approve a payment.
      </p>
      {error && (
        <div className="mt-6">
          <Notice tone="alert">{error}</Notice>
        </div>
      )}
      {network.payments ? (
        <>
          <Button
            tone="dark"
            mark="→"
            className="mt-7 w-full"
            onClick={() => void checkout.connect()}
          >
            Connect your Stellar wallet
          </Button>
          <div className="mt-10">
            <h3 className="font-medium">No testnet wallet? Practice with one of ours</h3>
            <ul className="mt-3 border-b border-line">
              {PROFILES.map((profile) => (
                <li key={profile.id} className="border-t border-line">
                  <button
                    type="button"
                    onClick={() => void checkout.practice(profile.id)}
                    className="group flex w-full items-center justify-between gap-6 py-4 text-left"
                  >
                    <span>
                      <span className="block font-medium group-hover:text-blue">
                        {profile.title}
                      </span>
                      <span className="block text-[14px] text-slate">{profile.holdings}</span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-slate transition-transform group-hover:translate-x-1 group-hover:text-blue"
                    >
                      →
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : (
        <div className="mt-6">
          <Notice title="Payments are not enabled on mainnet yet">
            This version only settles on Stellar testnet.
          </Notice>
        </div>
      )}
    </div>
  );
}

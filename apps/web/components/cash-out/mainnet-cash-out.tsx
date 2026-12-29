"use client";

import { UseNetwork, useService } from "@/components/site/network";
import { Notice } from "@/components/ui/notice";
import { CashOutFlow } from "./cash-out-flow";

/** Real payouts exist only inside the invited pilot. Everyone else sees why, and what works. */
export function MainnetCashOut() {
  const service = useService();
  if (service?.network === "mainnet" && !service.closed) return <CashOutFlow network="mainnet" />;
  return (
    <div className="space-y-5 border border-line bg-surface p-5 sm:p-8">
      <Notice title="Real payouts are not open">
        They need an invited pilot account and an identity check by the provider. The naira route
        below shows its terms today.
      </Notice>
      <UseNetwork name="testnet">Try the test provider on testnet</UseNetwork>
    </div>
  );
}

"use client";

import { UseNetwork, useService } from "@/components/site/network";
import { Notice } from "@/components/ui/notice";
import { nairaAvailability, type NairaTerms } from "@/lib/payout";
import { CashOutFlow } from "./cash-out-flow";

/** Real withdrawals open only when they fit inside mainnet's own limits. */
export function MainnetCashOut({ terms }: { terms: NairaTerms }) {
  const service = useService();
  const pilot = service?.closed === null ? service.pilot : null;
  const { open, buying, reasons } = nairaAvailability(
    terms,
    pilot ? Number(pilot.maximum) : service ? null : 0,
  );
  if (pilot && open) {
    return (
      <div className="space-y-4">
        {!buying && (
          <Notice title="Bring your own NGNC for now">
            {reasons.join(" ")} Accounts that already hold NGNC can still withdraw.
          </Notice>
        )}
        <CashOutFlow network="mainnet" terms={terms} />
      </div>
    );
  }
  return (
    <div className="space-y-5 self-start border border-line bg-surface p-5 sm:p-8">
      <h2 className="text-[26px] font-medium tracking-[-0.03em]">
        {service ? "Withdrawals are temporarily unavailable" : "Checking availability"}
      </h2>
      {service && (
        <Notice>
          <ul className="space-y-1.5">
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </Notice>
      )}
      <p className="text-[14px] text-slate">
        Your USDC stays in your own account until a withdrawal can go through.
      </p>
      <UseNetwork name="testnet">Practice a withdrawal on testnet</UseNetwork>
    </div>
  );
}

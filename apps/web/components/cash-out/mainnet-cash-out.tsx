"use client";

import { UseNetwork, useService } from "@/components/site/network";
import { Notice } from "@/components/ui/notice";
import { MAINNET_CEILING } from "@/lib/service";
import { payoutProblems, type NairaTerms } from "@/lib/payout";
import { CashOutFlow } from "./cash-out-flow";

/** Real payouts open only when they fit inside the pilot's own limits. */
export function MainnetCashOut({ terms }: { terms: NairaTerms }) {
  const service = useService();
  const pilot = service?.closed === null ? service.pilot : null;
  const problems = payoutProblems(terms, pilot ? Number(pilot.maximum) : MAINNET_CEILING);
  if (pilot && problems.length === 0) return <CashOutFlow network="mainnet" />;
  return (
    <div className="space-y-5 border border-line bg-surface p-5 sm:p-8">
      <Notice title="Real payouts are not open">
        <ul className="space-y-1.5">
          {!pilot && service && <li>The mainnet pilot is closed, and a payout is part of it.</li>}
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      </Notice>
      <p className="text-[14px] text-slate">
        These are our own safety limits, so we are not lifting them to make a payout work.
      </p>
      <UseNetwork name="testnet">Try the test provider on testnet</UseNetwork>
    </div>
  );
}

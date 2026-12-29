import type { Metadata } from "next";
import { CashOutFlow } from "@/components/cash-out/cash-out-flow";
import { NairaRoute } from "@/components/cash-out/naira-route";
import { AppHeader, SiteFooter } from "@/components/site/header";
import { UseNetwork } from "@/components/site/network";
import { OnNetwork } from "@/components/site/on-network";
import { SHELL, TITLE } from "@/components/site/page";
import { Notice } from "@/components/ui/notice";

export const metadata: Metadata = {
  title: "Cash out",
  description:
    "Turn USDC you have received into money in a bank account, through a Stellar anchor.",
};
export const revalidate = 300;

export default function CashOutPage() {
  return (
    <>
      <AppHeader />
      <main className={SHELL}>
        <div className="grid gap-x-16 gap-y-10 pt-8 sm:pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <div>
            <h1 className={TITLE}>
              From wallet
              <br />
              <span className="text-slate">to bank.</span>
            </h1>
            <p className="mt-6 max-w-[42ch] text-slate">
              For merchants who have been paid. A provider takes your USDC and pays your bank
              account. It checks who you are on its own pages, and we never see those details.
            </p>
            <p className="mt-4 max-w-[42ch] text-slate mainnet:hidden">
              This page uses the Stellar Development Foundation&apos;s test provider. Every step is
              real except the last: no bank is paid.
            </p>
          </div>
          <OnNetwork name="testnet">
            <CashOutFlow />
          </OnNetwork>
          <OnNetwork name="mainnet">
            <div className="space-y-5 border border-line bg-surface p-5 sm:p-8">
              <Notice title="No provider is connected on mainnet">
                Cashing out real money needs an agreement with a licensed provider. The naira route
                below shows what one looks like today.
              </Notice>
              <UseNetwork name="testnet">Try the test provider on testnet</UseNetwork>
            </div>
          </OnNetwork>
        </div>
        <NairaRoute />
      </main>
      <SiteFooter />
    </>
  );
}

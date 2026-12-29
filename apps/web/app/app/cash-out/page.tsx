import type { Metadata } from "next";
import { CashOutFlow } from "@/components/cash-out/cash-out-flow";
import { MainnetCashOut } from "@/components/cash-out/mainnet-cash-out";
import { NairaRoute } from "@/components/cash-out/naira-route";
import { AppHeader, SiteFooter } from "@/components/site/header";
import { OnNetwork } from "@/components/site/on-network";
import { SHELL, TITLE } from "@/components/site/page";
import { TextLink } from "@/components/site/text-link";
import { readNaira } from "@/server/naira";

export const metadata: Metadata = {
  title: "Cash out",
  description:
    "Turn USDC you have received into money in a bank account, through a Stellar anchor.",
};
export const revalidate = 300;

export default async function CashOutPage() {
  const naira = await readNaira();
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
              A second step, for money you have already received. A payout provider takes your USDC
              and pays your bank account. It checks who you are on its own pages, and we never see
              those details.
            </p>
            <p className="mt-4 max-w-[42ch] text-slate">
              Not been paid yet? <TextLink href="/app">Request a payment</TextLink>
            </p>
            <p className="mt-4 max-w-[42ch] text-slate mainnet:hidden">
              On testnet this runs against the Stellar Development Foundation&apos;s test provider,
              with test money. No bank is paid.
            </p>
          </div>
          <OnNetwork name="testnet">
            <CashOutFlow network="testnet" />
          </OnNetwork>
          <OnNetwork name="mainnet">
            <MainnetCashOut terms={naira} />
          </OnNetwork>
        </div>
        <NairaRoute terms={naira} />
      </main>
      <SiteFooter />
    </>
  );
}

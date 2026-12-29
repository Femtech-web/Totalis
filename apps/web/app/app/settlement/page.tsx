import type { Metadata } from "next";
import { formatAmount, NETWORKS } from "@totalis/core";
import { AppHeader, SiteFooter } from "@/components/site/header";
import { HEADING, PageIntro, Rows, SECTION, SHELL, type Row } from "@/components/site/page";
import { OnNetwork } from "@/components/site/on-network";
import { TextLink } from "@/components/site/text-link";
import { Facts } from "@/components/ui/disclosure";
import type { ServiceStatus } from "@/lib/service";
import { cached } from "@/server/cached";
import { describeService } from "@/server/service";

export const metadata: Metadata = {
  title: "Settlement options",
  description: "Where a payment can arrive, and which of those are open now.",
};
export const revalidate = 30;

const codes = NETWORKS.testnet.assets
  .filter(({ kind }) => kind !== "tokenized-security")
  .map(({ code }) => code);

const TESTNET: Row[] = [
  {
    title: "Stellar account",
    body: `Any listed asset, for example ${[...new Set(codes)].join(", ")}. Settles in about five seconds with one approval. The account must already accept the asset. Customers can also pay it with USDC on Base.`,
    status: "testnet",
    action: <TextLink href="/app">Request a payment</TextLink>,
  },
  {
    title: "Base account",
    body: "Circle's USDC only. One approval if the customer already holds USDC, two if they convert first. Paid when Base confirms it, not when it leaves Stellar.",
    status: "testnet",
    action: <TextLink href="/app">Request a payment on Base</TextLink>,
  },
  {
    title: "Bank account, US and Canadian dollars",
    body: "Cash out USDC you have received, through the Stellar Development Foundation's test anchor. It walks through the real steps with invented bank details, and pays no bank.",
    status: "sandbox",
    action: <TextLink href="/app/cash-out">Try a cash out</TextLink>,
  },
  {
    title: "Bank account, Nigerian naira",
    body: "LINK, the provider, works only with real money. Switch to mainnet to read its live terms.",
    status: "closed",
  },
];

const mainnetRoutes = ({ pilot }: ServiceStatus): Row[] => [
  {
    title: "Stellar account",
    body: pilot
      ? `Circle's USDC, up to ${Number(pilot.maximum)} per payment, between accounts we have invited.`
      : "Built, and switched off. It will open to a few invited accounts first, in Circle's USDC, with a small limit per payment.",
    status: pilot ? "pilot" : "closed",
  },
  {
    title: "Base account",
    body: "Needs the settlement contract, which has not been audited, so it stays on testnet.",
    status: "closed",
  },
  {
    title: "Bank account, Nigerian naira",
    body: "LINK redeems its NGNC token to Nigerian banks from 10,000 NGN, after its own identity checks. We read its terms and the market live. We have not run a payout.",
    status: "read",
    action: <TextLink href="/app/cash-out#naira">See the live terms</TextLink>,
  },
];

export default async function SettlementPage() {
  const [testnet, mainnet] = await Promise.all([
    cached("service:testnet", 30, () => describeService("testnet")),
    cached("service:mainnet", 30, () => describeService("mainnet")),
  ]);
  return (
    <>
      <AppHeader />
      <main className={SHELL}>
        <PageIntro
          title={
            <>
              Where the money
              <br />
              <span className="text-slate">can arrive.</span>
            </>
          }
        >
          Every payment goes from the customer&apos;s wallet to an account the merchant controls.
          These are the places it can end up, and what is open today.
        </PageIntro>
        <OnNetwork name="testnet">
          <Rows heading="h2" rows={TESTNET} />
        </OnNetwork>
        <OnNetwork name="mainnet">
          <Rows heading="h2" rows={mainnetRoutes(mainnet)} />
        </OnNetwork>
        <section className={SECTION} aria-labelledby="networks">
          <h2 id="networks" className={HEADING}>
            Both networks right now
          </h2>
          <div className="mt-8 grid gap-x-16 gap-y-10 md:grid-cols-2">
            {[testnet, mainnet].map((service) => (
              <div key={service.network}>
                <h3 className="mb-3 text-[20px] font-medium tracking-[-0.02em]">
                  Stellar {service.network}
                </h3>
                <Facts
                  rows={[
                    {
                      label: "Payments",
                      value: service.closed === null ? "Open" : "Closed",
                    },
                    {
                      label: "Money",
                      value: service.network === "testnet" ? "Test money, no value" : "Real",
                    },
                    {
                      label: "Most per payment",
                      value: service.pilot
                        ? `${formatAmount(BigInt(service.pilot.maximum.replace(".", "")))} USDC, invited accounts only`
                        : service.closed === null
                          ? "No limit"
                          : "Not applicable",
                    },
                    {
                      label: "Borrowing",
                      value:
                        service.network === "testnet" ? "Open, at Blend's test pool" : "Closed",
                    },
                  ]}
                />
                {service.closed && (
                  <p className="border-t border-line pt-3 text-[14px] text-slate">
                    {service.closed}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

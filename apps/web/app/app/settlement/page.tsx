import type { Metadata } from "next";
import { loadAnchor, NETWORKS, ONE, PAYOUT_PROVIDERS } from "@totalis/core";
import { AppHeader, SiteFooter } from "@/components/site/header";
import { NetworkLink } from "@/components/site/network";
import { HEADING, PageIntro, Rows, SECTION, SHELL, type Row } from "@/components/site/page";
import { OnNetwork } from "@/components/site/on-network";
import { TextLink } from "@/components/site/text-link";
import { Facts } from "@/components/ui/disclosure";
import { nairaAvailability, type NairaTerms } from "@/lib/payout";
import { MAINNET_CEILING, type ServiceStatus } from "@/lib/service";
import { cached } from "@/server/cached";
import { readNaira } from "@/server/naira";
import { describeService } from "@/server/service";

export const metadata: Metadata = {
  title: "Settlement",
  description: "Where a payment can arrive, what each route costs, and which are open now.",
};
export const revalidate = 30;

const codes = NETWORKS.testnet.assets
  .filter(({ kind }) => kind !== "tokenized-security")
  .map(({ code }) => code);

const NO_FEE = "None. You receive what you asked for";

const ONCHAIN_TESTNET: Row[] = [
  {
    title: "Stellar account",
    body: `Any listed asset, for example ${[...new Set(codes)].join(", ")}. The account must already accept it. Customers can also pay with USDC on Base.`,
    status: "testnet",
    facts: [
      { label: "Fee to you", value: NO_FEE },
      { label: "Paid by the customer", value: "Any conversion, shown first" },
      { label: "Smallest and largest", value: "No limit" },
      { label: "Arrives", value: "About 5 seconds, one approval" },
    ],
    action: <TextLink href="/app">Request a payment</TextLink>,
  },
  {
    title: "Base account",
    body: "Circle's USDC only. It counts as paid when Base confirms it, not when it leaves Stellar.",
    status: "testnet",
    facts: [
      { label: "Fee to you", value: NO_FEE },
      { label: "Paid by the customer", value: "Circle's delivery charge, shown first" },
      { label: "Smallest and largest", value: "No limit, to six decimals" },
      { label: "Arrives", value: "About 20 seconds, one or two approvals" },
    ],
    action: <TextLink href="/app">Request a payment on Base</TextLink>,
  },
];

const onchainMainnet = ({ closed, pilot, base }: ServiceStatus): Row[] => [
  {
    title: "Stellar account, paid from Stellar",
    body: pilot
      ? "Circle's USDC, between invited accounts. Real money."
      : "Circle's USDC. It opens to invited accounts first.",
    status: pilot && !closed ? "pilot" : "closed",
    facts: [
      { label: "Fee to you", value: NO_FEE },
      { label: "Paid by the customer", value: "Any conversion, shown first" },
      { label: "Largest", value: `${pilot ? Number(pilot.maximum) : MAINNET_CEILING} USDC` },
      { label: "Arrives", value: "About 5 seconds, one approval" },
    ],
    ...(pilot ? { action: <TextLink href="/app">Request a payment</TextLink> } : {}),
  },
  {
    title: "Stellar account, paid from Base",
    body: base.closed
      ? "Circle's USDC on Base. It opens to invited accounts first."
      : "Circle's USDC on Base, from invited accounts. Real money, and it cannot be called back once it leaves Base.",
    status: base.closed ? "closed" : "pilot",
    facts: [
      { label: "Fee to you", value: NO_FEE },
      { label: "Paid by the customer", value: "Circle's fee of about 0.013%, and gas on Base" },
      { label: "Largest", value: `${Number(base.maximum ?? MAINNET_CEILING)} USDC` },
      { label: "Arrives", value: "Usually under a minute, one or two approvals" },
    ],
    ...(base.closed ? {} : { action: <TextLink href="/app">Request a payment</TextLink> }),
  },
  {
    title: "Base account",
    body: "Available on testnet. It uses our settlement contract, which opens on mainnet only after an independent audit.",
    status: "closed",
  },
];

interface TestTerms {
  smallest: number;
  largest: number;
}

const bankTestnet = (terms: TestTerms | null): Row[] => [
  {
    title: "US and Canadian dollars",
    body: "Through the Stellar Development Foundation's test provider, with test money and invented bank details. No bank is paid.",
    status: "sandbox",
    facts: [
      { label: "You send", value: "USDC you have already received" },
      {
        label: "Smallest and largest",
        value: terms ? `${terms.smallest} to ${terms.largest} USDC` : "The provider did not answer",
      },
      { label: "Fee and exchange rate", value: "Set by the provider, shown before you send" },
      { label: "Status", value: "Reported by the provider" },
    ],
    action: <TextLink href="/app/cash-out">Try a cash out</TextLink>,
  },
  {
    title: "Nigerian naira",
    body: "Through LINK, which pays Nigerian banks with real money only. It is a mainnet route.",
    status: "closed",
    action: (
      <NetworkLink name="mainnet" href="/app/cash-out#naira">
        See today&apos;s terms on mainnet
      </NetworkLink>
    ),
  },
];

const bankMainnet = (naira: NairaTerms, { closed, pilot }: ServiceStatus): Row[] => {
  const { open, reasons } = nairaAvailability(
    naira,
    pilot && !closed ? Number(pilot.maximum) : null,
  );
  return [
    {
      title: "Nigerian naira",
      body: [
        "To any Nigerian bank LINK serves, after its own identity check. You can start with USDC.",
        ...reasons,
      ].join(" "),
      status: open ? "pilot" : "paused",
      facts: [
        { label: "Smallest", value: `${naira.smallest.toLocaleString("en")} NGN` },
        {
          label: "Costs",
          value: naira.cost === null ? "No price now" : `${naira.cost.toFixed(2)} USDC`,
        },
        {
          label: "Rate at that size",
          value:
            naira.rate === null
              ? "No price now"
              : `1 USDC for ${Math.round(naira.rate).toLocaleString("en")} NGN`,
        },
        {
          label: "LINK's fee",
          value:
            naira.fee === null
              ? "Shown by LINK"
              : naira.fee === 0
                ? "None listed"
                : `${naira.fee.toLocaleString("en")} NGN`,
        },
      ],
      action: <TextLink href="/app/cash-out#naira">Withdraw in naira</TextLink>,
    },
  ];
};

const STATUSES = [
  { label: "Not paid yet", value: "Nothing has moved. The link still works" },
  { label: "On its way", value: "Left the customer, not with you. Do not ship" },
  { label: "Paid", value: "The full amount is in your account. Final on Stellar" },
  { label: "Expired", value: "Nobody paid in time, and now nobody can" },
];

const PAYOUT_STATUSES = [
  { label: "Waiting for your details", value: "On the provider's page. Nothing has been sent" },
  { label: "Money sent", value: "Your USDC reached the provider. The ledger proves this" },
  { label: "Provider reports it paid", value: "Its own word. Check your bank account too" },
  { label: "Returned or stopped", value: "Only the provider can return money it holds" },
];

async function readTestTerms(): Promise<TestTerms | null> {
  const provider = PAYOUT_PROVIDERS.find(({ sandbox }) => sandbox)!;
  const anchor = await loadAnchor(NETWORKS.testnet, provider).catch(() => null);
  if (anchor?.minimum == null || anchor.maximum == null) return null;
  return {
    smallest: Number(anchor.minimum) / Number(ONE),
    largest: Number(anchor.maximum) / Number(ONE),
  };
}

export default async function SettlementPage() {
  const [mainnet, test, naira] = await Promise.all([
    cached("service:mainnet", 30, () => describeService("mainnet")),
    cached("test-anchor", 300, readTestTerms),
    readNaira(),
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
          Being paid and moving money to a bank are two separate steps. The customer finishes the
          first. The second is yours, whenever you want it.
        </PageIntro>
        <section className={SECTION} aria-labelledby="paid">
          <h2 id="paid" className={HEADING}>
            First, you are paid
          </h2>
          <p className="mt-4 max-w-[60ch] text-slate">
            From the customer&apos;s wallet straight to an account you control. We never hold it.
          </p>
          <OnNetwork name="testnet">
            <Rows rows={ONCHAIN_TESTNET} />
          </OnNetwork>
          <OnNetwork name="mainnet">
            <Rows rows={onchainMainnet(mainnet)} />
          </OnNetwork>
        </section>
        <section className={SECTION} aria-labelledby="bank">
          <h2 id="bank" className={HEADING}>
            Then, if you like, to a bank
          </h2>
          <p className="mt-4 max-w-[60ch] text-slate">
            A payout provider takes the money you received and pays your bank account. It decides
            who it serves, what it charges and when it is done.
          </p>
          <OnNetwork name="testnet">
            <Rows rows={bankTestnet(test)} />
          </OnNetwork>
          <OnNetwork name="mainnet">
            <Rows rows={bankMainnet(naira, mainnet)} />
          </OnNetwork>
        </section>
        <section className={SECTION} aria-labelledby="statuses">
          <h2 id="statuses" className={HEADING}>
            What each status means
          </h2>
          <div className="mt-8 grid gap-x-16 gap-y-10 md:grid-cols-2">
            <div>
              <h3 className="mb-3 text-[20px] font-medium tracking-[-0.02em]">A payment</h3>
              <Facts rows={STATUSES} />
            </div>
            <div>
              <h3 className="mb-3 text-[20px] font-medium tracking-[-0.02em]">A cash out</h3>
              <Facts rows={PAYOUT_STATUSES} />
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

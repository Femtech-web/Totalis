import Link from "next/link";
import { PROFILES } from "@/components/checkout/profiles";
import { Code } from "@/components/site/code";
import { SiteFooter, SiteHeader } from "@/components/site/header";
import { HeroDemo } from "@/components/site/hero-demo";
import { ButtonLink } from "@/components/ui/button";
import { HEADING, SECTION } from "@/components/site/page";
import { SHOP_URL } from "@/lib/links";
import { reach } from "@/lib/study";

const PAYMENTS = [
  ...PROFILES.map(({ id, title, outcome }) => ({ title, outcome, href: `/try?wallet=${id}` })),
  {
    title: "A shop that wants its money on Base",
    outcome: "The customer pays 8 USDC from Stellar. The shop receives it on another chain.",
    href: "/try?wallet=split&to=base",
  },
  {
    title: "A customer whose USDC is on Base",
    outcome:
      "They pay from MetaMask, and the shop is paid on Stellar. Bring a Base Sepolia wallet.",
    href: "/try?from=base",
  },
];

const GUARANTEES = [
  {
    title: "The full amount, in one asset",
    body: "The merchant asks for USDC and receives USDC, to the last decimal, whatever the customer paid with.",
  },
  {
    title: "All of it or none of it",
    body: "On Stellar, every conversion and the payment are one transaction. If any part fails, no balance moves.",
  },
  {
    title: "Once, with a public receipt",
    body: "Stellar refuses a second payment for the same request, and anyone can check the first without trusting us.",
  },
];

const SNIPPET = `const payment = totalis.createPayment({
  amount: "10",
  title: "One A3 print",
  reference: "HPR-1042",
});
// Send the customer to payment.url

const result = await totalis.verifyPayment(
  payment.token,
  { amount: "10", reference: "HPR-1042" },
);
if (result.status === "paid") ship();`;

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-[1160px] px-5 sm:px-10">
        <section className="pt-8 sm:pt-16">
          <div className="grid items-end gap-x-16 gap-y-6 lg:grid-cols-[minmax(0,1fr)_300px]">
            <h1 className="text-[clamp(44px,8.4vw,96px)] leading-[0.98] font-medium tracking-[-0.06em]">
              Pay with the value
              <br />
              <span className="text-slate">you already own.</span>
            </h1>
            <p className="max-w-[38ch] text-[17px] leading-relaxed text-slate lg:pb-2">
              Totalis is checkout for Stellar. Customers pay from the balances, investments or
              credit they have, and the merchant receives the exact amount.
            </p>
          </div>
          <div className="mt-12 sm:mt-16">
            <HeroDemo />
          </div>
        </section>

        <section className={SECTION} aria-labelledby="wallets">
          <h2 id="wallets" className={HEADING}>
            Seven payments that are usually hard
          </h2>
          <p className="mt-4 max-w-[56ch] text-slate">
            Each opens a real checkout on testnet. The first six come with a stocked practice
            wallet, need nothing installed and take under thirty seconds. Testnet prices are
            invented, so some amounts look odd.
          </p>
          <ul className="mt-10 border-b border-line">
            {PAYMENTS.map(({ title, outcome, href }) => (
              <li key={href} className="border-t border-line">
                <Link
                  href={href}
                  prefetch={false}
                  className="group grid gap-x-10 gap-y-2 py-6 sm:grid-cols-[minmax(0,4fr)_minmax(0,5fr)_auto] sm:items-baseline"
                >
                  <span className="text-[20px] font-medium tracking-[-0.02em] group-hover:text-link">
                    {title}
                  </span>
                  <span className="text-slate">{outcome}</span>
                  <span className="text-link">
                    Try it{" "}
                    <span
                      aria-hidden="true"
                      className="inline-block transition-transform group-hover:translate-x-1"
                    >
                      →
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className={SECTION} aria-labelledby="promise">
          <h2 id="promise" className={HEADING}>
            What a payment always does
          </h2>
          <dl className="mt-10 grid gap-x-12 gap-y-10 md:grid-cols-3">
            {GUARANTEES.map(({ title, body }) => (
              <div key={title}>
                <dt className="text-[20px] leading-snug font-medium tracking-[-0.02em]">{title}</dt>
                <dd className="mt-3 text-slate">{body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <Reach />

        <section
          className={`${SECTION} grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]`}
          aria-labelledby="developers"
        >
          <div>
            <h2 id="developers" className={HEADING}>
              Two calls to accept it
            </h2>
            <p className="mt-4 max-w-[46ch] text-slate">
              Create a payment, then check the ledger before you ship. Your customers keep the
              wallet they have, and you keep your own Stellar account. There is no API key, because
              there is nothing on our side to unlock.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/docs" tone="quiet" mark="→">
                Read the docs
              </ButtonLink>
              {SHOP_URL && (
                <ButtonLink href={SHOP_URL} tone="quiet" mark="↗">
                  Buy from a separate shop
                </ButtonLink>
              )}
            </div>
          </div>
          <Code label="On your server">{SNIPPET}</Code>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

function Reach() {
  const { accounts, usdc, eurc } = reach;
  const invoices = [
    { asset: "USDC", ...usdc },
    { asset: "EURC", ...eurc },
  ];
  const widest = Math.max(usdc.any, eurc.any);
  return (
    <section className={SECTION} aria-labelledby="reach">
      <h2 id="reach" className={`${HEADING} max-w-[18ch]`}>
        {usdc.uplift}% more accounts could pay the same invoice
      </h2>
      <p className="mt-4 max-w-[60ch] text-slate">
        We took {accounts.toLocaleString("en")} accounts that recently paid someone on Stellar
        mainnet and asked how many could pay 10 USDC, or 10 EURC, at live prices. The rarer the
        currency you ask for, the more this matters.
      </p>
      <div className="mt-10 grid gap-x-16 gap-y-12 md:grid-cols-2">
        {invoices.map(({ asset, alone, any }) => (
          <div key={asset}>
            <h3 className="text-[20px] font-medium tracking-[-0.02em]">Invoice for 10 {asset}</h3>
            <dl className="mt-5 space-y-5">
              <Bar label={`Holding enough ${asset}`} value={alone} of={widest} tone="bg-steel" />
              <Bar label="Using any balance they hold" value={any} of={widest} tone="bg-ink" />
            </dl>
          </div>
        ))}
      </div>
      <p className="mt-8 max-w-[64ch] text-[14px] text-slate">
        Nearly all of the gain comes from paying with one other balance, usually XLM. Only{" "}
        {usdc.onlyByCombining} accounts needed to combine several for the USDC invoice. This
        measures who could pay, not who would.
      </p>
    </section>
  );
}

function Bar({
  label,
  value,
  of,
  tone,
}: {
  label: string;
  value: number;
  of: number;
  tone: string;
}) {
  return (
    <div>
      <dt className="flex justify-between gap-6">
        <span>{label}</span>
        <span className="tabular font-medium">
          {value.toLocaleString("en")}
          <span className="sr-only"> accounts</span>
        </span>
      </dt>
      <dd className="mt-2 h-8" aria-hidden="true">
        <span className={`block h-full ${tone}`} style={{ width: `${(value / of) * 100}%` }} />
      </dd>
    </div>
  );
}

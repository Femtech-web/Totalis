import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site/header";
import { NetworkLink } from "@/components/site/network";
import { HEADING, PageIntro, Rows, SECTION, SHELL, type Row } from "@/components/site/page";
import { TextLink } from "@/components/site/text-link";
import { nairaAvailability } from "@/lib/payout";
import { cached } from "@/server/cached";
import { readNaira } from "@/server/naira";
import { describeService } from "@/server/service";

export const revalidate = 60;
export const metadata: Metadata = {
  title: "Product",
  description:
    "What a customer can pay with, where a merchant can be paid, and what happens in between.",
};

const pay = ({ stellar, base }: Mainnet): Row[] => [
  {
    title: "One balance",
    body: "The common case. A customer holding XLM or euros pays a USDC price without visiting an exchange first. Paying on Stellar is gasless, because Totalis covers the network fee.",
    status: "testnet",
    mainnet: stellar,
  },
  {
    title: "Several balances together",
    body: "When no single balance is enough, Totalis finds the cheapest mix that adds up to the exact price. It is one transaction, so either every part settles or none does.",
    status: "testnet",
    mainnet: stellar,
    action: <TextLink href="/try?wallet=split">Pay from three balances</TextLink>,
  },
  {
    title: "Part of an investment",
    body: "Tokenized government debt, such as Etherfuse's USTRY and CETES, can be sold for just the missing amount. Ordinary balances go first, the customer agrees each time, and it is refused when the market is too thin for a fair price. On testnet this uses a practice token.",
    status: "testnet",
    mainnet: stellar,
    action: (
      <span className="flex flex-wrap gap-x-6 gap-y-1">
        <TextLink href="/try?wallet=investment">Sell part of an investment</TextLink>
        <NetworkLink name="mainnet" href="/assets">
          See which real ones can pay now
        </NetworkLink>
      </span>
    ),
  },
  {
    title: "Credit against what you hold",
    body: "Keep the asset, lock it as collateral at Blend and borrow only the difference. The customer sees the rate, the total owed and the price at which collateral can be sold before agreeing.",
    status: "testnet",
    mainnet: "closed",
    action: <TextLink href="/try?wallet=credit">Borrow the difference</TextLink>,
  },
  {
    title: "Money not claimed yet",
    body: "Payments sent to a Stellar account can wait to be claimed. They are claimed and spent with the same approval.",
    status: "testnet",
    mainnet: stellar,
    action: <TextLink href="/try?wallet=unclaimed">Spend unclaimed money</TextLink>,
  },
  {
    title: "USDC on Base",
    body: "A customer with MetaMask or another Ethereum wallet pays from Base. Circle moves the USDC, usually within a minute, and the merchant is still paid on Stellar.",
    status: "testnet",
    mainnet: base,
    action: <TextLink href="/try?from=base">Pay from Base</TextLink>,
  },
];

const settle = ({ stellar, naira }: Mainnet): Row[] => [
  {
    title: "In any listed asset on Stellar",
    body: "Straight into the merchant's own account, about five seconds after approval. Totalis never holds it.",
    status: "testnet",
    mainnet: stellar,
  },
  {
    title: "In USDC on Base",
    body: "The customer still pays from Stellar. Circle destroys the USDC there and creates it on Base, in about twenty seconds. If the customer has to convert first, that is a second approval.",
    status: "testnet",
    mainnet: "closed",
    action: <TextLink href="/try?wallet=split&to=base">Pay a merchant on Base</TextLink>,
  },
  {
    title: "In a bank account",
    body: "A separate step after being paid. A payout provider checks who the merchant is, takes their USDC and pays the bank. On testnet this runs against the Stellar Development Foundation's test provider, and no bank is paid.",
    status: "sandbox",
    action: <TextLink href="/app/cash-out">Try a cash out</TextLink>,
  },
  {
    title: "In naira, to a Nigerian bank",
    body: "Through LINK, which checks the merchant and redeems NGNC, its naira token on Stellar, from 10,000 NGN. Totalis buys the NGNC with the merchant's USDC, and only at a fair price.",
    status: naira,
    action: (
      <NetworkLink name="mainnet" href="/app/cash-out#naira">
        See today&apos;s rate and limits
      </NetworkLink>
    ),
  },
];

const STAGES = [
  [
    "Quoted",
    "Live prices, network reserves and issuer limits decide what the wallet can really pay.",
  ],
  [
    "Approved",
    "The customer signs in their own wallet. The approval names the most they can be charged and lapses after three minutes.",
  ],
  [
    "Settled",
    "On Stellar in one transaction that happens in full or not at all. To or from Base in steps, and paid only on arrival.",
  ],
  [
    "Checked",
    "The merchant's server reads the ledger, matches the amount, asset and order, then ships once.",
  ],
];

interface Mainnet {
  stellar: "pilot" | "closed";
  base: "pilot" | "closed";
  naira: "pilot" | "paused";
}

async function readMainnet(): Promise<Mainnet> {
  const [{ closed, pilot, base }, terms] = await Promise.all([
    cached("service:mainnet", 30, () => describeService("mainnet")),
    readNaira(),
  ]);
  const open = pilot !== null && closed === null;
  return {
    stellar: open ? "pilot" : "closed",
    base: base.closed === null ? "pilot" : "closed",
    naira: nairaAvailability(terms, open ? Number(pilot.maximum) : null).open ? "pilot" : "paused",
  };
}

export default async function ProductPage() {
  const mainnet = await readMainnet();
  return (
    <>
      <SiteHeader />
      <main className={SHELL}>
        <PageIntro
          title={
            <>
              Any value in.
              <br />
              <span className="text-slate">Exact amount out.</span>
            </>
          }
        >
          Totalis is checkout for Stellar that accepts what people already hold. The customer keeps
          their wallet, the merchant keeps their account, and nobody hands their money to us.
        </PageIntro>
        <section className={SECTION} aria-labelledby="pay">
          <h2 id="pay" className={HEADING}>
            What a customer can pay with
          </h2>
          <Rows rows={pay(mainnet)} />
        </section>
        <section className={SECTION} aria-labelledby="settle">
          <h2 id="settle" className={HEADING}>
            Where a merchant can be paid
          </h2>
          <Rows rows={settle(mainnet)} />
        </section>
        <section className={SECTION} aria-labelledby="stages">
          <h2 id="stages" className={HEADING}>
            What happens in between
          </h2>
          <ol className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {STAGES.map(([title, body]) => (
              <li key={title} className="border-t-2 border-ink pt-4">
                <h3 className="text-[20px] font-medium tracking-[-0.02em]">{title}</h3>
                <p className="mt-2 text-slate">{body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-10 max-w-[64ch] text-slate">
            A finished payment cannot be reversed by us or by the network. Refunds are a new payment
            that the merchant sends.
          </p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

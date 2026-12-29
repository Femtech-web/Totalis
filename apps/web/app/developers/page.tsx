import type { Metadata } from "next";
import { Code } from "@/components/site/code";
import { CopyCode } from "@/components/site/copy-code";
import { SiteFooter, SiteHeader } from "@/components/site/header";
import { HEADING, PageIntro, SECTION, SHELL } from "@/components/site/page";
import { TextLink } from "@/components/site/text-link";
import { ButtonLink } from "@/components/ui/button";
import { FEEDBACK_URL, GITHUB_URL, NPM_URL, SHOP_URL } from "@/lib/links";

export const metadata: Metadata = {
  title: "Developers",
  description: "Accept Stellar payments funded by whatever your customer holds, in two calls.",
};

const CREATE = `import { Totalis } from "@usetotalis/checkout";

const totalis = new Totalis({
  network: "testnet",
  account: "G...", // your own account
});

const payment = totalis.createPayment({
  amount: "24.50",
  title: "Two risograph prints",
  reference: order.id,
});
// Save payment.token with the order.
// Send the customer to payment.url.`;

const VERIFY = `const result = await totalis.verifyPayment(
  order.paymentToken,
  { amount: order.total, reference: order.id },
);

if (result.status === "paid") {
  await fulfilOnce(store, result.id, () => ship(order));
}`;

const PIECES = [
  {
    title: "SDK",
    body: "A small server client and a browser helper that opens the checkout window. It holds no secret, because there is nothing on our side to unlock.",
    href: "/docs/sdk",
    label: "SDK reference",
  },
  {
    title: "Hosted checkout",
    body: "Wallets, quotes, consent and receipts are handled on our page, so your site never touches a wallet.",
    href: "/docs/checkout",
    label: "Add checkout to a site",
  },
  {
    title: "Status API",
    body: "One GET request answers whether a payment settled, from any language.",
    href: "/docs/http-api",
    label: "HTTP API",
  },
  {
    title: "Contract",
    body: "Used only for credit and payments to other chains, on testnet until it is audited. It keeps nothing, has no owner and cannot be upgraded.",
    href: "/docs/security",
    label: "Security and limits",
  },
];

export default function DevelopersPage() {
  return (
    <>
      <SiteHeader />
      <main className={SHELL}>
        <PageIntro
          title={
            <>
              Two calls.
              <br />
              <span className="text-slate">No key, no custody.</span>
            </>
          }
          aside={
            <p>
              Install <code className="font-mono text-[14px]">@usetotalis/checkout</code>. It needs
              Node 22 or newer.
            </p>
          }
        >
          Create a payment on your server, send the customer to it, then ask the ledger whether it
          settled before you ship.
        </PageIntro>
        <div className="mt-12 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
          <Code label="1. Create the payment">{CREATE}</Code>
          <Code label="2. Confirm it, once">{VERIFY}</Code>
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/docs" tone="primary" mark="→">
            Get started
          </ButtonLink>
          <ButtonLink href={NPM_URL} tone="quiet" mark="↗">
            Package on npm
          </ButtonLink>
          <ButtonLink href={GITHUB_URL} tone="quiet" mark="↗">
            Read the source
          </ButtonLink>
          {SHOP_URL && (
            <ButtonLink href={SHOP_URL} tone="quiet" mark="↗">
              Buy from the example shop
            </ButtonLink>
          )}
        </div>
        <section className={SECTION} aria-labelledby="pieces">
          <h2 id="pieces" className={HEADING}>
            What you get
          </h2>
          <dl className="mt-10 grid gap-x-16 gap-y-10 md:grid-cols-2">
            {PIECES.map(({ title, body, href, label }) => (
              <div key={title}>
                <dt className="text-[20px] font-medium tracking-[-0.02em]">{title}</dt>
                <dd className="mt-2 max-w-[52ch] space-y-3 text-slate">
                  <p>{body}</p>
                  <TextLink href={href}>{label}</TextLink>
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section className={SECTION} aria-labelledby="feedback">
          <h2 id="feedback" className={HEADING}>
            Tell us what you need
          </h2>
          <p className="mt-4 max-w-[60ch] text-slate">
            If you run a shop or a service on Stellar, we would like to hear what would help you
            accept payments this way. An issue on GitHub is enough.
          </p>
          <ButtonLink href={FEEDBACK_URL} tone="quiet" mark="↗" className="mt-6">
            Give feedback
          </ButtonLink>
        </section>
      </main>
      <SiteFooter />
      <CopyCode />
    </>
  );
}

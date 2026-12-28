import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Code } from "@/components/site/code";
import { SiteFooter, SiteHeader } from "@/components/site/header";

export const metadata: Metadata = {
  title: "Developers",
  description: "Accept exact Stellar payments from any balance your customer holds.",
};

const SERVER = `import { Totalis } from "@totalis/checkout";

export const totalis = new Totalis({
  checkoutUrl: "https://your-totalis-host",
  network: "testnet",
  account: "G...",              // your own Stellar account
  asset: "USDC:G...",           // what you want to receive
  merchantName: "Halden Print Room",
});

const payment = totalis.createPayment({
  amount: "10",                 // a string, never a float
  title: "Tide Table, A3",
  reference: "HPR-1042",        // your order number
});
// Keep payment.token with the order.`;

const BROWSER = `import { openCheckout } from "@totalis/checkout/browser";

button.onclick = async () => {
  const order = createOrder();  // your server, returns a promise
  const outcome = await openCheckout(order.then((o) => o.url));
  await confirmOrder(await order, outcome);
};`;

const EMBED = `<script src="https://your-totalis-host/embed.js" defer></script>

<button data-totalis-checkout="https://your-totalis-host/pay/...">
  Pay 10 USDC
</button>

<script>
  document.addEventListener("totalis:paid", (event) => {
    console.log(event.detail.hash);
  });
</script>`;

const VERIFY = `const result = await totalis.verifyPayment(order.token, {
  amount: order.amount,         // from your records,
  reference: order.reference,   // not from the browser
  hash,                         // optional, makes it faster
});

if (result.status === "paid") {
  await ship(order, result.receipt.hash);
}`;

const STATUS = `GET /api/status?request=<token>

{
  "id": "6d7425caf3fada74...",
  "status": "paid",             // or "open", "expired"
  "receipt": {
    "hash": "da20a10831196aac...",
    "received": "10.0000000",
    "payer": "GBPYZAVP...",
    "method": "balances",       // or "credit"
    "legs": [ ... ]
  }
}`;

const SECTIONS = [
  { id: "create", label: "Create a payment" },
  { id: "open", label: "Open the checkout" },
  { id: "verify", label: "Confirm it was paid" },
  { id: "status", label: "Without the package" },
  { id: "inside", label: "What happens inside" },
  { id: "limits", label: "Limits to know" },
];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-8 border-t border-line pt-8 pb-14">
      <h2 className="text-[28px] leading-tight font-medium tracking-[-0.035em]">{title}</h2>
      <div className="mt-4 max-w-[68ch] space-y-5 text-graphite">{children}</div>
    </section>
  );
}

export default function DocsPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-[1160px] px-5 pt-8 sm:px-10 sm:pt-14">
        <h1 className="max-w-[16ch] text-[clamp(40px,6vw,68px)] leading-[1] font-medium tracking-[-0.055em]">
          Accept any balance. <span className="text-slate">Receive one asset.</span>
        </h1>
        <p className="mt-6 max-w-[56ch] text-[17px] text-slate">
          You need a Stellar account that can receive the asset you want. Totalis never holds your
          money or your customer&apos;s, and there is no key to sign up for.
        </p>
        <div className="mt-14 grid gap-x-16 lg:grid-cols-[200px_minmax(0,1fr)]">
          <nav aria-label="On this page" className="mb-10 lg:sticky lg:top-8 lg:self-start">
            <ul className="flex flex-wrap gap-x-5 text-[15px] lg:block">
              {SECTIONS.map(({ id, label }) => (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    className="flex min-h-10 items-center text-slate transition-colors hover:text-ink"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="min-w-0">
            <Section id="create" title="Create a payment on your server">
              <p>
                The price must come from your server. The link that comes back contains the whole
                request, so there is nothing to register with us first.
              </p>
              <Code label="Server">{SERVER}</Code>
            </Section>
            <Section id="open" title="Open the checkout">
              <p>
                It opens in its own window, not a frame. Wallet extensions do not run reliably
                inside another site&apos;s frame, and customers should see whose page they are
                approving a payment on.
              </p>
              <Code label="Browser, with a bundler">{BROWSER}</Code>
              <p>
                Pass the promise rather than waiting for it first. Browsers only allow a new window
                that opens during the click itself.
              </p>
              <p>No build step? Use the script. It is about 1 KB.</p>
              <Code label="Plain HTML">{EMBED}</Code>
            </Section>
            <Section id="verify" title="Confirm it was paid">
              <p>
                Messages from a browser are only a hint. <code>verifyPayment</code> reads Stellar
                and answers paid only if the right request was paid to your account, in your asset,
                for exactly the right amount.
              </p>
              <Code label="Server">{VERIFY}</Code>
              <p>
                It asks for the amount and order number again on purpose. Someone could write their
                own request for a smaller amount and pay that. Comparing against your records stops
                it.
              </p>
            </Section>
            <Section id="status" title="Without the package">
              <p>
                Any backend can read the same answer over HTTP. Compare the amount and account with
                your own records before you ship.
              </p>
              <Code label="HTTP">{STATUS}</Code>
            </Section>
            <Section id="inside" title="What happens inside">
              <p>
                <strong className="font-medium text-ink">From balances.</strong> The planner reads
                the wallet, order books and pools, then picks the cheapest mix that lands on the
                exact amount. If one balance does it at a similar cost, it uses one. The result is a
                single Stellar transaction with one payment per asset, all to the merchant. Each
                conversion names the exact amount to deliver and the most it may cost.
              </p>
              <p>
                <strong className="font-medium text-ink">With credit.</strong> Only if the customer
                chooses it. A small contract spends their balance and borrows the gap from Blend
                straight to the merchant, in one call. If the merchant would receive anything other
                than the exact amount, everything is undone.
              </p>
              <p>
                <strong className="font-medium text-ink">Fees.</strong> The checkout server wraps
                the signed payment and pays the network fee. It first checks that the transaction is
                this payment and nothing else.
              </p>
            </Section>
            <Section id="limits" title="Limits to know">
              <ul className="list-disc space-y-3 pl-5">
                <li>Payments run on testnet only. Mainnet is used for read-only quotes.</li>
                <li>
                  A failed transaction moves no assets but still uses a network fee, which we cover.
                </li>
                <li>
                  Credit fills a gap in the settlement asset. It cannot be mixed with converting
                  other balances, because Stellar does not allow contract calls and ordinary
                  payments in the same transaction.
                </li>
                <li>
                  Two different people could pay the same link within the same few seconds. The
                  credit contract refuses the second. For balance payments, both would appear on
                  your account and you would refund one.
                </li>
                <li>
                  Addresses that need a memo, such as exchange deposit addresses, cannot be used to
                  receive.
                </li>
                <li>The contract has not been audited.</li>
              </ul>
            </Section>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

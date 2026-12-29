import type { Metadata } from "next";
import deployment from "@totalis/core/testnet.json" with { type: "json" };
import { RequestPanel } from "@/components/request/request-panel";
import { AppHeader, SiteFooter } from "@/components/site/header";
import { TITLE } from "@/components/site/page";

export const metadata: Metadata = {
  title: "Request a payment",
  description: "Make a link that anyone can pay from whatever they hold on Stellar.",
};

export default function RequestPage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto grid max-w-[1160px] gap-x-16 gap-y-10 px-5 pt-8 sm:px-10 sm:pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div>
          <h1 className={TITLE}>
            Ask for an
            <br />
            <span className="text-slate">exact amount.</span>
          </h1>
          <p className="mt-6 max-w-[42ch] text-slate">
            You choose the amount, the asset and where it should arrive. Whoever opens the link pays
            from what they hold, and you receive what you asked for.
          </p>
          <p className="mt-4 max-w-[42ch] text-slate">
            The link contains the whole request. There is no account to create, and we keep no copy.
            Your browser remembers the links you make so you can check on them.
          </p>
        </div>
        <RequestPanel samples={{ stellar: deployment.merchant, remote: deployment.baseMerchant }} />
      </main>
      <SiteFooter />
    </>
  );
}

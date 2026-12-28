import type { Metadata } from "next";
import deployment from "@totalis/core/testnet.json" with { type: "json" };
import { CreateForm } from "@/components/create-form";
import { SiteFooter, SiteHeader } from "@/components/site/header";

export const metadata: Metadata = {
  title: "Request a payment",
  description: "Make a link that anyone can pay from whatever they hold on Stellar.",
};

export default function CreatePage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto grid max-w-[1160px] gap-x-16 gap-y-10 px-5 pt-8 sm:px-10 sm:pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div>
          <h1 className="text-[clamp(40px,6vw,68px)] leading-[1] font-medium tracking-[-0.055em]">
            Ask for an
            <br />
            <span className="text-slate">exact amount.</span>
          </h1>
          <p className="mt-6 max-w-[42ch] text-slate">
            You choose the amount and the asset. Whoever opens the link pays from what they hold,
            and you receive what you asked for.
          </p>
          <p className="mt-4 max-w-[42ch] text-slate">
            The link contains the whole request. There is no account to create, and we store
            nothing.
          </p>
        </div>
        <CreateForm sampleAccount={deployment.merchant} />
      </main>
      <SiteFooter />
    </>
  );
}

import type { Metadata } from "next";
import { CheckForm } from "@/components/check-form";
import { SiteFooter, SiteHeader } from "@/components/site/header";

export const metadata: Metadata = {
  title: "Check a wallet",
  description: "See what a Stellar wallet could really pay right now, using live mainnet prices.",
};

export default function CheckPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto grid max-w-[1160px] gap-x-16 gap-y-10 px-5 pt-8 sm:px-10 sm:pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div>
          <h1 className="text-[clamp(40px,6vw,68px)] leading-[1] font-medium tracking-[-0.055em]">
            What could
            <br />
            <span className="text-slate">this wallet pay?</span>
          </h1>
          <p className="mt-6 max-w-[42ch] text-slate">
            A wallet&apos;s displayed total is not what it can spend. Some is reserved, some is tied
            up in offers, and some has no buyer at that price.
          </p>
          <p className="mt-4 max-w-[42ch] text-slate">
            This runs the same planner as the checkout against live Stellar markets. It cannot move
            anything.
          </p>
        </div>
        <CheckForm />
      </main>
      <SiteFooter />
    </>
  );
}

import type { Metadata } from "next";
import { PowerPanel } from "@/components/power/power-panel";
import { AppHeader, SiteFooter } from "@/components/site/header";
import { TITLE } from "@/components/site/page";

export const metadata: Metadata = {
  title: "Purchasing power",
  description:
    "See what a Stellar wallet could really pay right now, and why the rest of it cannot.",
};

export default function PowerPage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto grid max-w-[1160px] gap-x-16 gap-y-10 px-5 pt-8 sm:px-10 sm:pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div>
          <h1 className={TITLE}>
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
            anything, and you do not need a wallet to try it.
          </p>
        </div>
        <PowerPanel />
      </main>
      <SiteFooter />
    </>
  );
}

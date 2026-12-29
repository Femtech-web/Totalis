import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site/header";
import { PageIntro, SHELL } from "@/components/site/page";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className={SHELL}>
        <PageIntro title="Nothing is at this address">
          If you followed a payment link, ask the merchant to send it again. Part of it may be
          missing.
        </PageIntro>
        <div className="mt-10 flex flex-wrap gap-3">
          <ButtonLink href="/" tone="primary" mark="→">
            Go to the home page
          </ButtonLink>
          <ButtonLink href="/docs" tone="quiet">
            Read the docs
          </ButtonLink>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

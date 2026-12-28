import Link from "next/link";
import type { ReactNode } from "react";

export function Wordmark() {
  return (
    <Link href="/" className="flex items-center gap-3 text-[18px] font-medium tracking-[-0.02em]">
      <span aria-hidden="true" className="flex h-6 w-9 gap-px border border-ink p-[3px]">
        <span className="block w-1/2 bg-ink" />
        <span className="block w-1/3 bg-slate" />
        <span className="block flex-1 bg-steel" />
      </span>
      Totalis
    </Link>
  );
}

const LINKS = [
  { href: "/create", label: "Request a payment" },
  { href: "/check", label: "Check a wallet" },
  { href: "/docs", label: "Developers" },
];

export function SiteHeader() {
  return (
    <header className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 py-6 sm:px-10">
      <Wordmark />
      <nav aria-label="Main" className="flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
        {LINKS.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className="flex min-h-11 items-center text-slate transition-colors hover:text-ink"
          >
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

export function CheckoutHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="mx-auto flex max-w-[1160px] items-center justify-between gap-6 px-5 py-6 sm:px-10">
      <Wordmark />
      <div className="flex items-center gap-4 text-[14px] text-slate">{children}</div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mx-auto mt-24 max-w-[1160px] px-5 pb-10 sm:px-10">
      <div className="flex flex-wrap justify-between gap-x-10 gap-y-4 border-t border-line pt-6 text-[13px] text-slate">
        <p className="max-w-[56ch]">
          Payments run on Stellar testnet with test money. Mainnet is read-only. The contract has
          not been audited.
        </p>
        <p>Built on Stellar. Credit by Blend.</p>
      </div>
    </footer>
  );
}

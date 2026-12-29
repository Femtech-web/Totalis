import Link from "next/link";
import type { ReactNode } from "react";
import { FEEDBACK_URL, GITHUB_URL } from "@/lib/links";
import { NavLinks } from "./nav-links";
import { NetworkLine, NetworkSwitch } from "./network";
import { ThemeToggle } from "./theme-toggle";

export function Wordmark() {
  return (
    <Link
      href="/"
      className="flex min-h-11 w-fit items-center gap-3 text-[18px] font-medium tracking-[-0.02em]"
    >
      <span aria-hidden="true" className="flex h-6 w-9 gap-px border border-ink p-[3px]">
        <span className="block w-1/2 bg-ink" />
        <span className="block w-1/3 bg-slate" />
        <span className="block flex-1 bg-steel" />
      </span>
      Totalis
    </Link>
  );
}

const SITE_LINKS = [
  { href: "/product", label: "Product" },
  { href: "/assets", label: "Assets" },
  { href: "/developers", label: "Developers" },
  { href: "/docs", label: "Docs" },
];

const APP_LINKS = [
  { href: "/app", label: "Request" },
  { href: "/app/power", label: "Purchasing power" },
  { href: "/app/settlement", label: "Settlement" },
  { href: "/app/cash-out", label: "Cash out" },
];

function Bar({
  label,
  links,
  children,
}: {
  label: string;
  links: typeof SITE_LINKS;
  children: ReactNode;
}) {
  return (
    <header className="mx-auto max-w-[1160px] px-5 py-4 sm:px-10 lg:py-6">
      <div className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 lg:grid-cols-[1fr_auto_1fr]">
        <Wordmark />
        <div className="flex items-center gap-2 lg:order-last lg:justify-self-end">
          <NetworkSwitch className="hidden lg:flex" />
          <ThemeToggle />
          {children}
        </div>
        <NavLinks label={label} links={links} />
      </div>
      <div className="mt-2 flex items-center gap-4 text-[13px] lg:mt-5 lg:border-t lg:border-line lg:pt-3 lg:text-[14px] lg:hidden lg:mainnet:flex">
        <NetworkSwitch className="flex shrink-0 lg:hidden" />
        <NetworkLine />
      </div>
    </header>
  );
}

export function SiteHeader() {
  return (
    <Bar label="Main" links={SITE_LINKS}>
      <Link
        href="/app"
        className="flex min-h-11 items-center bg-blue px-5 whitespace-nowrap text-[15px] font-medium text-white transition-colors hover:bg-blue-deep"
      >
        Launch app
      </Link>
    </Bar>
  );
}

export function AppHeader() {
  return (
    <Bar label="App" links={APP_LINKS}>
      <Link
        href="/docs"
        className="flex min-h-11 items-center text-[15px] text-slate transition-colors hover:text-ink"
      >
        Docs
      </Link>
    </Bar>
  );
}

export function CheckoutHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="mx-auto flex max-w-[1160px] items-center justify-between gap-6 px-5 py-5 sm:px-10">
      <Wordmark />
      <div className="flex items-center gap-3 text-[14px] text-slate">
        {children}
        <ThemeToggle />
      </div>
    </header>
  );
}

export function SiteFooter() {
  const link = "underline decoration-mist underline-offset-4 hover:decoration-slate";
  return (
    <footer className="mx-auto mt-24 max-w-[1160px] px-5 pb-10 sm:px-10">
      <div className="flex flex-wrap justify-between gap-x-10 gap-y-4 border-t border-line pt-6 text-[13px] text-slate">
        <p className="max-w-[58ch]">
          Payments run on Stellar testnet with test money. On mainnet, prices and balances are read
          live and payments are switched off. The contract has not been audited.
        </p>
        <p className="flex gap-5">
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className={link}>
            Source
          </a>
          <a href={FEEDBACK_URL} target="_blank" rel="noreferrer" className={link}>
            Give feedback
          </a>
        </p>
      </div>
    </footer>
  );
}

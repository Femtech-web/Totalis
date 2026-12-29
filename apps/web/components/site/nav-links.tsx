"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLinks({
  label,
  links,
}: {
  label: string;
  links: readonly { href: string; label: string }[];
}) {
  const path = usePathname();
  const current = [...links]
    .sort((a, b) => b.href.length - a.href.length)
    .find(({ href }) => path === href || path.startsWith(`${href}/`));
  return (
    <nav
      aria-label={label}
      className="col-span-2 -mx-5 flex gap-x-4 overflow-x-auto px-5 text-[14px] sm:gap-x-6 sm:text-[15px] [scrollbar-width:none] lg:col-span-1 lg:mx-0 lg:gap-x-5 xl:gap-x-7 lg:px-0"
    >
      {links.map(({ href, label: text }) => (
        <Link
          key={href}
          href={href}
          aria-current={current?.href === href ? "page" : undefined}
          className="flex min-h-11 shrink-0 items-center whitespace-nowrap text-slate transition-colors hover:text-ink aria-[current=page]:text-ink"
        >
          {text}
        </Link>
      ))}
    </nav>
  );
}

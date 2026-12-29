import Link from "next/link";
import type { ReactNode } from "react";

export function TextLink({
  href,
  onClick,
  children,
}: {
  href: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      onClick={onClick}
      className="group inline-flex items-center gap-1.5 text-link"
    >
      <span className="underline decoration-mist underline-offset-4 group-hover:decoration-link">
        {children}
      </span>
      <span aria-hidden="true" className="transition-transform group-hover:translate-x-1">
        →
      </span>
    </Link>
  );
}

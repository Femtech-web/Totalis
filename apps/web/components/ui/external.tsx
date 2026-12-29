import type { ReactNode } from "react";

export function External({
  href,
  children,
  className = "",
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`text-link underline decoration-mist underline-offset-4 hover:decoration-link ${className}`}
    >
      {children}
    </a>
  );
}

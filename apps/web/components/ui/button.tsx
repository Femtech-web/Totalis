import type { ButtonHTMLAttributes, ReactNode } from "react";
import Link from "next/link";

type Tone = "primary" | "dark" | "quiet";

const TONES: Record<Tone, string> = {
  primary: "border-blue bg-blue text-white enabled:hover:bg-blue-deep hover:border-blue-deep",
  dark: "border-ink bg-ink text-on-ink enabled:hover:bg-graphite",
  quiet: "border-mist bg-transparent text-ink enabled:hover:border-slate enabled:hover:bg-wash",
};

const BASE =
  "inline-flex min-h-12 items-center justify-between gap-6 border px-5 py-3 text-[15px] font-medium leading-tight transition-colors duration-150 disabled:opacity-45";

export function Button({
  tone = "dark",
  mark,
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; mark?: ReactNode }) {
  return (
    <button type="button" className={`${BASE} ${TONES[tone]} ${className}`} {...props}>
      <span>{children}</span>
      {mark && <span aria-hidden="true">{mark}</span>}
    </button>
  );
}

export function ButtonLink({
  href,
  tone = "dark",
  mark,
  className = "",
  children,
}: {
  href: string;
  tone?: Tone;
  mark?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const tones = TONES[tone].replaceAll("enabled:", "");
  return (
    <Link href={href} className={`${BASE} ${tones} ${className}`}>
      <span>{children}</span>
      {mark && <span aria-hidden="true">{mark}</span>}
    </Link>
  );
}

export function TextButton({ className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`text-[14px] text-slate underline decoration-mist underline-offset-4 transition-colors enabled:hover:text-ink enabled:hover:decoration-slate disabled:opacity-45 ${className}`}
      {...props}
    />
  );
}

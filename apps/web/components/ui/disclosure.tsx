import type { ReactNode } from "react";

export function Disclosure({
  summary,
  children,
  className = "",
}: {
  summary: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <details className={`group ${className}`}>
      <summary className="flex min-h-11 list-none items-center gap-2 text-[14px] text-slate transition-colors hover:text-ink">
        <span
          aria-hidden="true"
          className="inline-block text-[11px] transition-transform duration-200 group-open:rotate-90"
        >
          ▸
        </span>
        {summary}
      </summary>
      <div className="pt-1 pb-3 pl-5">{children}</div>
    </details>
  );
}

/** Label and value rows. The one way numbers are itemised across the product. */
export function Facts({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="text-[14px]">
      {rows.map(({ label, value }) => (
        <div key={label} className="flex justify-between gap-6 border-t border-line py-2.5">
          <dt className="text-slate">{label}</dt>
          <dd className="tabular min-w-0 text-right break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

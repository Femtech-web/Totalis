import type { ReactNode } from "react";

export interface StepItem {
  label: string;
  detail?: ReactNode;
  state: "done" | "active" | "waiting";
}

export function Steps({ items }: { items: readonly StepItem[] }) {
  return (
    <ol className="border-b border-line">
      {items.map(({ label, detail, state }) => (
        <li
          key={label}
          aria-current={state === "active" ? "step" : undefined}
          className={`grid grid-cols-[20px_1fr] gap-4 border-t border-line py-4 ${state === "waiting" ? "text-slate" : ""}`}
        >
          <span
            aria-hidden="true"
            className={`mt-1 h-4 w-4 ${state === "done" ? "bg-ink" : state === "active" ? "animate-pulse-soft bg-blue" : "border border-mist"}`}
          />
          <span className="min-w-0">
            <span className="block font-medium">
              {label}
              {state === "done" && <span className="sr-only">, done</span>}
            </span>
            {detail && state !== "waiting" && (
              <span className="block text-[14px] text-slate">{detail}</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

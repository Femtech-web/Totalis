import type { ReactNode } from "react";
import { Facts } from "@/components/ui/disclosure";

/** Page titles everywhere except the home page. */
export const TITLE = "text-[clamp(34px,4.6vw,52px)] leading-[1.04] font-medium tracking-[-0.05em]";
export const HEADING =
  "text-[clamp(25px,2.8vw,32px)] leading-[1.12] font-medium tracking-[-0.035em] text-balance";
export const SECTION = "mt-20 border-t border-line pt-10 sm:mt-28 sm:pt-14";
export const SHELL = "mx-auto max-w-[1160px] px-5 sm:px-10";

export function PageIntro({
  title,
  children,
  aside,
}: {
  title: ReactNode;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="grid items-end gap-x-16 gap-y-6 pt-8 sm:pt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
      <h1 className={TITLE}>{title}</h1>
      <div className="max-w-[48ch] space-y-3 text-[17px] text-slate lg:pb-1">
        <p>{children}</p>
        {aside}
      </div>
    </div>
  );
}

export type Availability =
  | "testnet"
  | "mainnet"
  | "pilot"
  | "sandbox"
  | "read"
  | "paused"
  | "closed";

const LABEL: Record<Availability, string> = {
  testnet: "On testnet",
  mainnet: "On mainnet",
  pilot: "Invited only",
  sandbox: "Provider sandbox",
  read: "Live, read only",
  paused: "Temporarily unavailable",
  closed: "Not open yet",
};

export function Status({ of }: { of: Availability }) {
  const open = of !== "read" && of !== "paused" && of !== "closed";
  return (
    <span className="inline-flex items-center gap-2 text-[14px] whitespace-nowrap text-slate">
      <span
        aria-hidden="true"
        className={`size-2.5 ${open ? "bg-ink" : of === "read" ? "border-2 border-ink" : "border border-steel"}`}
      />
      {LABEL[of]}
    </span>
  );
}

export interface Row {
  title: string;
  body: ReactNode;
  status: Availability;
  /** The same thing on mainnet, when `status` describes testnet. */
  mainnet?: "pilot" | "paused" | "closed";
  /** Fees, limits and timing, for rows that are a route money can take. */
  facts?: { label: string; value: ReactNode }[];
  action?: ReactNode;
}

export function Rows({
  rows,
  heading: Heading = "h3",
}: {
  rows: readonly Row[];
  heading?: "h2" | "h3";
}) {
  return (
    <ul className="mt-10 border-b border-line">
      {rows.map(({ title, body, status, mainnet, facts, action }) => (
        <li
          key={title}
          className="grid gap-x-10 gap-y-2 border-t border-line py-6 md:grid-cols-[minmax(0,4fr)_minmax(0,6fr)_176px]"
        >
          <Heading className="text-[20px] leading-snug font-medium tracking-[-0.02em]">
            {title}
          </Heading>
          <div className="space-y-3 text-slate">
            <p>{body}</p>
            {facts && (
              <div className="border-b border-line text-ink">
                <Facts rows={facts} />
              </div>
            )}
            {action}
          </div>
          <p className="md:text-right">
            <Status of={status} />
            {mainnet && (
              <span className="block text-[13px] text-slate">
                Mainnet: {LABEL[mainnet].toLowerCase()}
              </span>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}

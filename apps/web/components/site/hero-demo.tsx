"use client";

import { useState } from "react";
import { SHOP_URL } from "@/lib/links";
import { ButtonLink } from "../ui/button";
import { External } from "../ui/external";
import { FundBar, toneClass } from "../ui/fund-bar";

const DUE = 10;
/** The practice wallet a visitor gets, at mainnet prices of 29 December 2026. */
const BALANCES = [
  { code: "USDC", held: "4.00 USDC", worth: 4 },
  { code: "XLM", held: "36.50 XLM", worth: 3.98 },
  { code: "EURC", held: "3.00 EURC", worth: 3.16 },
];

/** Turn balances on and off and watch the amount due fill up. The whole idea in one control. */
export function HeroDemo() {
  const [used, setUsed] = useState<ReadonlySet<string>>(new Set(BALANCES.map(({ code }) => code)));
  let remaining = DUE;
  const parts = BALANCES.map((balance, index) => {
    const weight = used.has(balance.code) ? Math.min(balance.worth, remaining) : 0;
    remaining -= weight;
    return { ...balance, weight, index };
  });
  const covered = remaining < 0.005;

  const toggle = (code: string) =>
    setUsed((current) => {
      const next = new Set(current);
      if (!next.delete(code)) next.add(code);
      return next;
    });

  return (
    <div>
      <div className="flex items-baseline justify-between gap-6">
        <p className="text-[15px] text-slate">Halden Print Room is asking for</p>
        <p className="tabular text-[15px] font-medium">10.00 USDC</p>
      </div>
      <div className="mt-3">
        <FundBar
          height="h-20 sm:h-28"
          total={DUE}
          segments={parts
            .filter(({ weight }) => weight > 0)
            .map(({ code, weight, index }) => ({ key: code, label: code, weight, tone: index }))}
        />
      </div>
      <ul className="mt-5 grid gap-px border border-line bg-line sm:grid-cols-3">
        {parts.map(({ code, held, weight, index }) => {
          const on = used.has(code);
          return (
            <li key={code} className="bg-paper">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(code)}
                className="flex w-full items-center gap-4 p-4 text-left transition-colors hover:bg-surface"
              >
                <span
                  aria-hidden="true"
                  className={`h-5 w-5 shrink-0 border ${on ? `${toneClass(index)} border-transparent` : "border-steel"}`}
                />
                <span className={on ? "" : "opacity-55"}>
                  <span className="tabular block font-medium">{held}</span>
                  <span className="tabular block text-[14px] text-slate">
                    {on ? (weight > 0 ? `pays ${weight.toFixed(2)}` : "not needed") : "turned off"}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-x-10 gap-y-4">
        <p aria-live="polite" className="text-[15px] text-slate">
          {covered
            ? "None of these is enough alone. Together they pay it exactly."
            : `${remaining.toFixed(2)} USDC short. Turn a balance back on.`}
        </p>
        <div className="flex w-full flex-wrap items-center gap-x-6 gap-y-3 sm:w-auto">
          {SHOP_URL && (
            <span className="order-last text-[15px] sm:order-none">
              <External href={SHOP_URL}>Or buy from a separate shop</External>
            </span>
          )}
          <ButtonLink href="/try?wallet=split" tone="primary" mark="→" className="w-full sm:w-auto">
            Make this payment, no wallet needed
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}

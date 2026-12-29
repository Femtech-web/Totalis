import type { ReactNode } from "react";
import { assetCode, formatAmount, NETWORKS, type SupportedAsset } from "@totalis/core";
import type { Borrowing, PowerState } from "@/hooks/use-power";
import { money } from "@/lib/format";
import type { GroupId, Power, PowerRow } from "@/lib/power";
import { TextLink } from "../site/text-link";
import { FundBar, toneClass } from "../ui/fund-bar";

const GROUPS: { id: GroupId; title: string; about: string }[] = [
  { id: "ready", title: "Ready to spend", about: "Already in the currency being asked for." },
  {
    id: "convert",
    title: "Can be converted",
    about: "Exchanged in the same payment, only as much as it needs.",
  },
  { id: "claim", title: "Waiting to be claimed", about: "Claimed and spent with one approval." },
  {
    id: "invest",
    title: "Investments",
    about:
      "Kept, unless the owner agrees to sell part of one. Other balances go first, and the owner can choose to keep those instead.",
  },
  { id: "stuck", title: "Cannot pay today", about: "Held, but no use at checkout right now." },
];

export function PowerReport({ state, power }: { state: PowerState; power: Power }) {
  const { network, source, unlisted, borrowing } = state;
  const { quote, selling, groups } = power;
  const shown = quote.result.ok ? quote : selling.result.ok ? selling : null;
  const plan = shown?.result.ok ? shown.result.plan : null;
  const tones = new Map(selling.holdings.map(({ asset }, index) => [asset.id, index]));
  const used = new Set(plan?.legs.map(({ asset }) => asset));
  const empty = GROUPS.every(({ id }) => groups[id].length === 0);
  return (
    <section aria-live="polite" className="mt-8 border border-line bg-surface p-5 sm:p-8">
      {source === "example" && (
        <p className="mb-5 inline-block border border-mist px-2 py-0.5 text-[13px] text-slate">
          Example wallet · live {network.name} prices
        </p>
      )}
      <h2 className="text-[26px] leading-tight font-medium tracking-[-0.03em]">
        {headline(power)}
      </h2>
      {plan && (
        <div className="mt-6">
          <FundBar
            total={Number(quote.amount)}
            segments={plan.legs.map((leg) => ({
              key: leg.asset,
              label: assetCode(leg.asset),
              weight: Number(leg.delivers),
              tone: tones.get(leg.asset) ?? 0,
            }))}
          />
        </div>
      )}
      {empty && <p className="mt-6 text-slate">It holds none of the assets Totalis recognises.</p>}
      {GROUPS.filter(({ id }) => groups[id].length > 0).map(({ id, title, about }) => (
        <Group key={id} title={title} about={about}>
          {groups[id].map((row) => (
            <Row
              key={row.key}
              row={row}
              network={network.name}
              tone={used.has(row.asset.id) ? (tones.get(row.asset.id) ?? 0) : null}
            />
          ))}
        </Group>
      ))}
      <Group
        title="Borrowing instead of selling"
        about="A loan against an asset the owner keeps. A separate choice, with its own approval."
      >
        <li className="border-t border-line py-3.5 text-[15px]">
          <Loan borrowing={borrowing} />
        </li>
      </Group>
      <p className="mt-5 text-[14px] text-slate">
        One payment could reach {formatAmount(quote.reachable)} {assetCode(quote.settlement)}
        {selling.reachable > quote.reachable &&
          `, or ${formatAmount(selling.reachable)} with investments`}
        , after reserves, open offers and conversion costs.
        {unlisted > 0 &&
          ` ${unlisted} other ${unlisted === 1 ? "balance is" : "balances are"} in assets we do not recognise, so ${unlisted === 1 ? "it was" : "they were"} left out.`}
      </p>
      {source === "example" && (
        <p className="mt-5">
          <TextLink href="/try?wallet=split">Make a payment like this with test money</TextLink>
        </p>
      )}
    </section>
  );
}

function headline({ quote, selling, groups }: Power): string {
  if (quote.result.ok) {
    const { legs } = quote.result.plan;
    return legs.length === 1
      ? `Yes, from ${assetCode(legs[0]!.asset)} alone`
      : `Yes, from ${legs.length} balances together`;
  }
  if (selling.result.ok) {
    const sold = selling.result.plan.legs
      .filter(({ asset }) => groups.invest.some((row) => row.asset.id === asset))
      .reduce((sum, { delivers }) => sum + delivers, 0n);
    return `Yes, if ${money(sold, selling.settlement)} comes from an investment`;
  }
  return `Not yet. It can reach ${money(selling.reachable, selling.settlement)}`;
}

function Group({ title, about, children }: { title: string; about: string; children: ReactNode }) {
  return (
    <div className="mt-8">
      <h3 className="font-medium">{title}</h3>
      <p className="text-[14px] text-slate">{about}</p>
      <ul className="mt-3 border-b border-line">{children}</ul>
    </div>
  );
}

function Row({
  row: { asset, amount, delivers, note },
  network,
  tone,
}: {
  row: PowerRow;
  network: keyof typeof NETWORKS;
  /** Its colour in the bar above, when this payment would use it. */
  tone: number | null;
}) {
  const settles = asset.id === NETWORKS[network].circleUsdc;
  return (
    <li className="flex justify-between gap-6 border-t border-line py-3.5 text-[15px]">
      <span className="min-w-0">
        <span className="flex items-center gap-2 font-medium">
          {tone !== null && (
            <span aria-hidden="true" className={`size-3 border border-steel ${toneClass(tone)}`} />
          )}
          {asset.code}
          {tone !== null && <span className="sr-only">, used for this payment</span>}
        </span>
        <span className="block text-[14px] text-slate">{describe(asset, note)}</span>
      </span>
      <span className="tabular shrink-0 text-right">
        <span className="block">{money(amount, asset.id)}</span>
        {delivers !== null && !settles && (
          <span className="block text-[14px] text-slate">pays up to {formatAmount(delivers)}</span>
        )}
      </span>
    </li>
  );
}

const describe = ({ name, note: label }: SupportedAsset, note: string | null) =>
  [label ?? name, note].filter(Boolean).join(". ").replace("..", ".");

function Loan({ borrowing }: { borrowing: Borrowing }) {
  switch (borrowing.state) {
    case "checking":
      return <span className="text-slate">Asking the lending pools</span>;
    case "unknown":
      return <span className="text-slate">The lending pools did not answer.</span>;
    case "closed":
      return (
        <span className="text-slate">
          Not available. {borrowing.pools.join(" and ")}{" "}
          {borrowing.pools.length === 1 ? "is" : "are"} not lending today.
        </span>
      );
    case "open": {
      const { capacity, pool } = borrowing;
      if (capacity.amount === 0n) {
        return (
          <span className="text-slate">
            {pool} is lending, but this wallet has nothing it accepts as security.
          </span>
        );
      }
      return (
        <span>
          Up to {formatAmount(capacity.amount)} of {pool}&apos;s test dollar
          {capacity.collateral && `, against ${assetCode(capacity.collateral)}`}.{" "}
          <span className="text-slate">
            Only for a price in that dollar. Checkout shows the rate and the risk first.
          </span>
        </span>
      );
    }
  }
}

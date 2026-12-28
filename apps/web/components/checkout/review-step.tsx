import {
  assetCode,
  formatAmount,
  ONE,
  type CreditPlan,
  type PaymentPlan,
  type PaymentRequest,
  type PricedHolding,
  type Quote,
} from "@totalis/core";
import type { Checkout } from "@/hooks/use-checkout";
import { approximate, money, percent } from "@/lib/format";
import { Button } from "../ui/button";
import { Disclosure, Facts } from "../ui/disclosure";
import { FundBar, toneClass, type FundSegment } from "../ui/fund-bar";
import { Notice } from "../ui/notice";

const number = (amount: bigint) => Number(amount) / Number(ONE);

export function ReviewStep({ checkout, request }: { checkout: Checkout; request: PaymentRequest }) {
  const { quote, credit, method, error, excluded } = checkout;
  if (!quote) return null;

  const plan = quote.result.ok ? quote.result.plan : null;
  const loan = credit?.ok ? credit.plan : null;
  const borrowing = method === "credit" && loan !== null;
  const tones = new Map(quote.holdings.map(({ asset }, index) => [asset.id, index]));
  const segments = borrowing
    ? creditSegments(loan, tones)
    : plan
      ? planSegments(plan, tones)
      : reachableSegments(quote, tones);
  const ready = borrowing ? checkout.consent : plan !== null;
  const symbol = assetCode(request.asset);

  return (
    <div>
      <h2 className="text-[26px] font-medium tracking-[-0.03em]">
        {headline(borrowing, plan, loan, quote, symbol)}
      </h2>
      <div className="mt-6">
        <FundBar segments={segments} total={number(quote.amount)} />
      </div>

      {!plan && !borrowing && (
        <div className="mt-5">
          <Notice title={`This wallet can cover ${money(quote.reachable, request.asset)}`}>
            {loan
              ? "You can add money to it, or borrow the difference below."
              : excluded.size > 0
                ? "Allow one of the balances you turned off, or pay from another wallet."
                : "Add money to it, or pay from another wallet."}
          </Notice>
        </div>
      )}

      {loan && <MethodChoice checkout={checkout} plan={plan} loan={loan} symbol={symbol} />}

      {borrowing ? (
        <LoanTerms loan={loan} checkout={checkout} />
      ) : (
        <Holdings checkout={checkout} quote={quote} plan={plan} tones={tones} />
      )}

      {error && (
        <div className="mt-6">
          <Notice tone="alert">{error}</Notice>
        </div>
      )}

      <Button
        tone="primary"
        mark="→"
        className="mt-7 min-h-14 w-full text-[17px]"
        disabled={!ready}
        onClick={() => void checkout.pay()}
      >
        {borrowing
          ? `Borrow ${formatAmount(loan.borrow)} and pay ${formatAmount(quote.amount)} ${symbol}`
          : `Pay ${formatAmount(quote.amount)} ${symbol}`}
      </Button>
      <p className="mt-3 text-[13px] text-slate">
        Either all of it goes through or none of it does. The network fee is covered for you.
      </p>
      {!borrowing && plan && <PlanDetails plan={plan} checkout={checkout} />}
    </div>
  );
}

function headline(
  borrowing: boolean,
  plan: PaymentPlan | null,
  loan: CreditPlan | null,
  quote: Quote,
  symbol: string,
): string {
  if (borrowing && loan) return `Borrow ${formatAmount(loan.borrow)} ${symbol} for the rest`;
  if (!plan) {
    const short = quote.amount - quote.reachable;
    return `You are ${formatAmount(short > 0n ? short : 0n)} ${symbol} short`;
  }
  if (plan.claims.length) return "Your unclaimed money covers this";
  if (plan.legs.length === 1) return `Your ${assetCode(plan.legs[0]!.asset)} covers this`;
  return `${plan.legs.length === 2 ? "Two" : plan.legs.length === 3 ? "Three" : plan.legs.length} balances, one payment`;
}

function planSegments(plan: PaymentPlan, tones: ReadonlyMap<string, number>): FundSegment[] {
  return plan.legs.map((leg, index) => ({
    key: leg.asset,
    label: assetCode(leg.asset),
    weight: number(leg.delivers),
    tone: tones.get(leg.asset) ?? index,
  }));
}

function creditSegments(loan: CreditPlan, tones: ReadonlyMap<string, number>): FundSegment[] {
  const own = {
    key: loan.settlement,
    label: assetCode(loan.settlement),
    weight: number(loan.fromBalance),
    tone: tones.get(loan.settlement) ?? 0,
  };
  const borrowed = {
    key: "borrowed",
    label: "Borrowed",
    weight: number(loan.borrow),
    tone: 0,
    credit: true,
  };
  return loan.fromBalance > 0n ? [own, borrowed] : [borrowed];
}

function reachableSegments(quote: Quote, tones: ReadonlyMap<string, number>): FundSegment[] {
  const total = number(quote.amount);
  let room = total;
  return quote.holdings.flatMap(({ asset, value }) => {
    if (!value || !quote.sources.some((source) => source.asset === asset.id)) return [];
    const weight = Math.min(room, value / Number(ONE));
    room -= weight;
    return weight > 0
      ? [{ key: asset.id, label: asset.code, weight, tone: tones.get(asset.id) ?? 0 }]
      : [];
  });
}

function MethodChoice({
  checkout,
  plan,
  loan,
  symbol,
}: {
  checkout: Checkout;
  plan: PaymentPlan | null;
  loan: CreditPlan;
  symbol: string;
}) {
  const options = [
    {
      id: "balances" as const,
      title: "Use what I have",
      detail: plan ? "No debt." : "Not enough on its own.",
    },
    {
      id: "credit" as const,
      title: `Borrow ${formatAmount(loan.borrow)} ${symbol}`,
      detail: loan.collateral
        ? `Keep your ${assetCode(loan.collateral.asset)} as collateral instead of selling it.`
        : "Uses the collateral you already have at Blend.",
    },
  ];
  return (
    <fieldset className="mt-6">
      <legend className="sr-only">How to pay</legend>
      <div className="grid sm:grid-cols-2">
        {options.map(({ id, title, detail }, index) => {
          const chosen = checkout.method === id;
          return (
            <label
              key={id}
              className={`relative cursor-pointer border p-4 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue ${chosen ? "z-10 border-ink bg-white" : "border-line bg-wash hover:border-steel"} ${index ? "-mt-px sm:mt-0 sm:-ml-px" : ""}`}
            >
              <input
                type="radio"
                name="method"
                className="sr-only"
                checked={chosen}
                onChange={() => checkout.choose(id)}
              />
              <span className="block font-medium">{title}</span>
              <span className="mt-0.5 block text-[14px] leading-snug text-slate">{detail}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function Holdings({
  checkout,
  quote,
  plan,
  tones,
}: {
  checkout: Checkout;
  quote: Quote;
  plan: PaymentPlan | null;
  tones: ReadonlyMap<string, number>;
}) {
  return (
    <ul className="mt-6 border-b border-line">
      {quote.holdings.map((holding) => {
        const { asset } = holding;
        const leg = plan?.legs.find((item) => item.asset === asset.id);
        const claimed = plan?.claims
          .filter((claim) => claim.asset === asset.id)
          .reduce((sum, claim) => sum + claim.amount, 0n);
        const allowed = !checkout.excluded.has(asset.id);
        return (
          <li key={asset.id} className="border-t border-line">
            <label
              className={`grid cursor-pointer grid-cols-[20px_1fr_auto] items-center gap-x-4 py-4 ${allowed ? "" : "opacity-55"}`}
            >
              <input
                type="checkbox"
                className="peer sr-only"
                checked={allowed}
                onChange={() => checkout.toggleAsset(asset.id)}
                aria-label={`Allow ${asset.code} to be used`}
              />
              <span
                aria-hidden="true"
                className={`flex h-5 w-5 items-center justify-center border text-[12px] leading-none peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue ${allowed ? `${toneClass(tones.get(asset.id) ?? 0)} border-transparent ${needsDarkMark(tones.get(asset.id) ?? 0) ? "text-ink" : "text-white"}` : "border-steel bg-white"}`}
              >
                {allowed ? "✓" : ""}
              </span>
              <span className="min-w-0">
                <span className="block font-medium">{asset.code}</span>
                <span className="block text-[14px] leading-snug text-slate">
                  {availability(holding, claimed ?? 0n)}
                </span>
              </span>
              <span className="tabular text-right">
                {leg ? (
                  <>
                    <span className="block font-medium">{money(leg.expected, asset.id)}</span>
                    {leg.path.length > 1 && (
                      <span className="block text-[14px] text-slate">
                        gives {money(leg.delivers, quote.settlement)}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-[14px] text-slate">
                    {usefulness(holding, allowed, plan !== null, quote.settlement)}
                  </span>
                )}
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

const needsDarkMark = (tone: number) => tone % 5 === 2 || tone % 5 === 3;

function usefulness(
  { value }: PricedHolding,
  allowed: boolean,
  covered: boolean,
  settlement: string,
): string {
  if (!allowed) return "Turned off";
  if (!value) return "Cannot be used";
  return covered ? "Not needed" : `gives ${approximate(value, settlement)}`;
}

function availability(holding: PricedHolding, claimed: bigint): string {
  const { asset, spendable, value, authorized } = holding;
  if (!authorized) return "Frozen by its issuer";
  const base = `${money(spendable, asset.id)} available`;
  if (claimed > 0n) return `${base}, plus ${money(claimed, asset.id)} waiting to be claimed`;
  if (value === null) return `${base}, no market for it right now`;
  return base;
}

function LoanTerms({ loan, checkout }: { loan: CreditPlan; checkout: Checkout }) {
  const symbol = assetCode(loan.settlement);
  return (
    <div className="mt-6">
      <Facts
        rows={[
          { label: "From your balance", value: money(loan.fromBalance, loan.settlement) },
          {
            label: "You borrow",
            value: <strong className="font-medium">{money(loan.borrow, loan.settlement)}</strong>,
          },
          ...(loan.collateral
            ? [
                {
                  label: "Locked as collateral until you repay",
                  value: money(loan.collateral.amount, loan.collateral.asset),
                },
              ]
            : []),
          {
            label: "Interest today",
            value: `${percent(loan.borrowApr)} a year, about ${loan.interest30Days.toFixed(2)} ${symbol} a month`,
          },
          { label: "You will owe in total", value: money(loan.totalOwedAfter, loan.settlement) },
          {
            label: "Collateral can be sold if it falls",
            value: percent(loan.priceDropToLiquidation, 0),
          },
          {
            label: "You could still borrow",
            value: approximate(loan.remainingCapacity * Number(ONE), loan.settlement),
          },
        ]}
      />
      <label className="flex cursor-pointer items-start gap-3 border-t border-line pt-4 text-[14px] leading-snug">
        <input
          type="checkbox"
          checked={checkout.consent}
          onChange={(event) => checkout.setConsent(event.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 accent-blue"
        />
        <span>
          I am taking a loan of {money(loan.borrow, loan.settlement)} from Blend. I have to repay it
          myself, the rate can change, and my collateral can be sold if its price falls.
        </span>
      </label>
      <Disclosure summary="About this loan" className="mt-2">
        <p className="text-[14px] text-slate">
          The loan comes from the {loan.poolName} lending pool. Totalis does not lend, hold your
          collateral or earn interest. If the loan is refused, nothing is locked, borrowed or paid.
          {loan.collateral &&
            ` The pool's test oracle values ${assetCode(loan.collateral.asset)} at $${loan.collateral.price.toFixed(2)}, which differs from the market price.`}
        </p>
      </Disclosure>
    </div>
  );
}

function PlanDetails({ plan, checkout }: { plan: PaymentPlan; checkout: Checkout }) {
  const converted = plan.legs.filter((leg) => leg.path.length > 1);
  return (
    <Disclosure summary="Limits and route" className="mt-3">
      <Facts
        rows={[
          ...converted.map((leg) => ({
            label: `Most ${assetCode(leg.asset)} you can be charged`,
            value: money(leg.limit, leg.asset, 4),
          })),
          ...converted.map((leg) => ({
            label: `${assetCode(leg.asset)} is converted`,
            value: leg.path.map(assetCode).join(" → "),
          })),
          {
            label: "Lost to conversion",
            value: plan.conversionCost
              ? `about ${approximate(plan.conversionCost, plan.settlement)}`
              : "nothing",
          },
          { label: "Merchant receives", value: `exactly ${money(plan.amount, plan.settlement)}` },
          {
            label: "Payment ID",
            value: <span className="font-mono text-[12px] break-all">{checkout.id}</span>,
          },
        ]}
      />
      <p className="border-t border-line pt-3 text-[13px] text-slate">
        Your approval expires three minutes after you give it. If prices move past these limits
        first, the payment is cancelled.
      </p>
    </Disclosure>
  );
}

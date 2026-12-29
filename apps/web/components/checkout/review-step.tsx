import {
  assetCode,
  formatAmount,
  isRemoteQuote,
  ONE,
  placesFor,
  roundTogether,
  type CreditPlan,
  type PaymentPlan,
  type PaymentRequest,
  type PricedHolding,
  type Quote,
  type RemoteDestination,
  type RemoteQuote,
} from "@totalis/core";
import type { Checkout } from "@/hooks/use-checkout";
import { isInvestment } from "@totalis/core";
import { approximate, fullMoney, money, percent } from "@/lib/format";
import { Button } from "../ui/button";
import { ClosedNotice } from "./closed-notice";
import { Disclosure, Facts } from "../ui/disclosure";
import { FundBar, toneClass, type FundSegment } from "../ui/fund-bar";
import { Notice } from "../ui/notice";

const number = (amount: bigint) => Number(amount) / Number(ONE);

export function ReviewStep({ checkout, request }: { checkout: Checkout; request: PaymentRequest }) {
  const { quote, credit, method, error, excluded, remote, needsSale, service } = checkout;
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
  const across = isRemoteQuote(quote) ? quote : null;
  const converting = across?.approvals === 2;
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
          <Notice
            title={`This wallet can cover ${money(
              roundTogether([quote.reachable, quote.amount - quote.reachable])[0]!,
              request.asset,
            )}`}
          >
            {needsSale
              ? "Selling part of an investment would cover the rest. That is off until you allow it below."
              : loan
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
      {across && remote && plan && <AcrossTerms quote={across} remote={remote} request={request} />}

      {error && (
        <div className="mt-6">
          <Notice tone="alert">{error}</Notice>
        </div>
      )}

      {service?.closed ? (
        <div className="mt-7">
          <ClosedNotice network={checkout.network.name} reason={service.closed} />
        </div>
      ) : (
        <>
          <Button
            tone="primary"
            mark="→"
            className="mt-7 min-h-14 w-full text-[17px]"
            disabled={!ready}
            onClick={() => void checkout.pay()}
          >
            {borrowing
              ? `Borrow ${formatAmount(loan.borrow)} and pay ${formatAmount(checkout.amount)} ${symbol}`
              : converting
                ? `Approve 1 of 2: convert to ${symbol}`
                : `Pay ${fullMoney(checkout.amount, request.asset)}${remote ? ` on ${remote.chain.name}` : ""}`}
          </Button>
          <p className="mt-3 text-[13px] text-slate">
            {across
              ? converting
                ? "Two approvals, because Stellar cannot convert and leave for another chain at once. If you stop after the first, the USDC stays in your wallet."
                : "You hold enough USDC, so one approval pays. It is gasless: Stellar's network fee is covered for you."
              : "Either all of it goes through or none of it does. It is gasless: the network fee is covered for you."}
          </p>
        </>
      )}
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
    const [, short] = roundTogether([quote.reachable, quote.amount - quote.reachable]);
    return `You are ${formatAmount(short!)} ${symbol} short`;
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
              className={`relative cursor-pointer border p-4 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-link ${chosen ? "z-10 border-ink bg-surface" : "border-line bg-wash hover:border-steel"} ${index ? "-mt-px sm:mt-0 sm:-ml-px" : ""}`}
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

function AcrossTerms({
  quote,
  remote,
  request,
}: {
  quote: RemoteQuote;
  remote: RemoteDestination;
  request: PaymentRequest;
}) {
  return (
    <div className="mt-6 border-b border-line">
      <Facts
        rows={[
          {
            label: `The merchant receives on ${remote.chain.name}`,
            value: `exactly ${fullMoney(quote.amount - quote.deliveryFee, request.asset)}`,
          },
          {
            label: "Circle's delivery charge, at most",
            value: fullMoney(quote.deliveryFee, request.asset),
          },
          { label: "Leaves your wallet", value: fullMoney(quote.amount, request.asset) },
        ]}
      />
    </div>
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
  const shares = plan
    ? roundTogether(
        plan.legs.map(({ delivers }) => delivers),
        placesFor(plan.amount),
      )
    : [];
  return (
    <ul className="mt-6 border-b border-line">
      {quote.holdings.map((holding) => {
        const { asset } = holding;
        const index = plan?.legs.findIndex((item) => item.asset === asset.id) ?? -1;
        const leg = plan?.legs[index];
        const investment = isInvestment(asset);
        const claimed = plan?.claims
          .filter((claim) => claim.asset === asset.id)
          .reduce((sum, claim) => sum + claim.amount, 0n);
        const allowed = investment
          ? checkout.selling.has(asset.id)
          : !checkout.excluded.has(asset.id);
        return (
          <li key={asset.id} className="border-t border-line">
            <label
              className={`grid cursor-pointer grid-cols-[20px_1fr_auto] items-center gap-x-4 py-4 ${allowed || investment ? "" : "opacity-60"}`}
            >
              <input
                type="checkbox"
                className="peer sr-only"
                checked={allowed}
                onChange={() => checkout.toggleAsset(asset)}
                aria-label={
                  investment
                    ? `I agree to sell part of my ${asset.code} for this payment`
                    : `Allow ${asset.code} to be used`
                }
              />
              <span
                aria-hidden="true"
                className={`flex h-5 w-5 items-center justify-center border text-[12px] leading-none peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-link ${allowed ? `${toneClass(tones.get(asset.id) ?? 0)} border-transparent ${needsDarkMark(tones.get(asset.id) ?? 0) ? "text-ink" : "text-on-ink"}` : "border-steel bg-surface"}`}
              >
                {allowed ? "✓" : ""}
              </span>
              <span className="min-w-0">
                <span className="block font-medium">
                  {asset.code}
                  {asset.note && asset.name !== asset.code && (
                    <span className="font-normal text-slate"> · {asset.name}</span>
                  )}
                </span>
                <span className="block text-[14px] leading-snug text-slate">
                  {availability(holding, claimed ?? 0n)}
                </span>
                {investment && (
                  <span className="mt-1 block text-[14px] leading-snug">
                    {allowed
                      ? "You agreed to sell part of this investment. What you sell stops earning, and selling can be taxable."
                      : `Tick to agree to sell part of your ${asset.code}. You keep the rest.`}
                  </span>
                )}
              </span>
              <span className="tabular text-right">
                {leg ? (
                  <>
                    <span className="block font-medium">{money(leg.expected, asset.id)}</span>
                    {leg.path.length > 1 && (
                      <span className="block text-[14px] text-slate">
                        gives {fullMoney(shares[index]!, quote.settlement)}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-[14px] text-slate">
                    {usefulness(holding, allowed || investment, plan !== null, quote.settlement)}
                  </span>
                )}
              </span>
            </label>
          </li>
        );
      })}
      {plan && sellsBeside(plan, quote) && (
        <li className="border-t border-line py-4 text-[14px] text-slate">
          Your other balances go first, so less of the investment is sold. Untick one to keep it and
          sell more of the investment instead.
        </li>
      )}
    </ul>
  );
}

/** True when an investment is sold in the same payment as something the customer could keep. */
function sellsBeside({ legs, settlement }: PaymentPlan, { holdings }: Quote): boolean {
  const investments = new Set(
    holdings.filter(({ asset }) => isInvestment(asset)).map(({ asset }) => asset.id),
  );
  return (
    legs.some(({ asset }) => investments.has(asset)) &&
    legs.some(({ asset }) => asset !== settlement && !investments.has(asset))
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
  const [own, borrowed] = roundTogether([loan.fromBalance, loan.borrow]) as [bigint, bigint];
  return (
    <div className="mt-6">
      <Facts
        rows={[
          { label: "From your balance", value: money(own, loan.settlement) },
          {
            label: "You borrow",
            value: <strong className="font-medium">{money(borrowed, loan.settlement)}</strong>,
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
          ...(isRemoteQuote(checkout.quote!)
            ? []
            : [
                {
                  label: "Merchant receives",
                  value: `exactly ${fullMoney(plan.amount, plan.settlement)}`,
                },
              ]),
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

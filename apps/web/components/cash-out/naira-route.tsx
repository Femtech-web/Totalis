"use client";

import { useService } from "@/components/site/network";
import { HEADING, SECTION, Status } from "@/components/site/page";
import { Facts } from "@/components/ui/disclosure";
import { percent } from "@/lib/format";
import { MOST_LOSS, nairaAvailability, type NairaTerms } from "@/lib/payout";
import { MAINNET_CEILING } from "@/lib/service";

const naira = (amount: number) => `${amount.toLocaleString("en")} NGN`;
const checked = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

const Checking = () => <span className="text-[14px] text-slate">Checking availability</span>;

/** Withdrawing to a Nigerian bank: what it costs now, and whether it is open. */
export function NairaRoute({ terms }: { terms: NairaTerms }) {
  const { smallest, cost, rate, loss, fee, checkedAt } = terms;
  const service = useService("mainnet");
  const pilot = service?.closed === null ? service.pilot : null;
  const maximum = pilot ? Number(pilot.maximum) : MAINNET_CEILING;
  const { open, buying, reasons } = nairaAvailability(terms, pilot ? maximum : null);
  return (
    <section
      className={`${SECTION} grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]`}
      aria-labelledby="naira"
    >
      <div>
        <h2 id="naira" className={HEADING}>
          Naira, to a Nigerian bank
        </h2>
        <p className="mt-4 max-w-[46ch] text-slate">
          Withdraw what you have been paid to a Nigerian bank account. LINK, the provider, redeems
          NGNC, its naira token on Stellar, and sends naira to your bank.
        </p>
        <p className="mt-4 max-w-[46ch] text-slate">
          You can start with USDC. Totalis buys the NGNC for you at a price you approve, and only
          after LINK has accepted your details.
        </p>
        <div className="mt-6">
          {service ? <Status of={open ? "pilot" : "paused"} /> : <Checking />}
          <p className="mt-2 max-w-[46ch] text-[14px] text-slate">
            {buying
              ? "Real money, for invited merchants. It opens to more accounts once the first withdrawals are verified."
              : open
                ? `Invited merchants who already hold NGNC can withdraw. Buying it here is paused while the market costs more than ${percent(MOST_LOSS, 0)}.`
                : service && `${reasons.join(" ")} It opens to invited merchants first.`}
          </p>
        </div>
      </div>
      <div>
        <Facts
          rows={[
            { label: "Your bank receives", value: naira(smallest - (fee ?? 0)) },
            { label: "You pay", value: cost === null ? "No price now" : `${cost.toFixed(2)} USDC` },
            {
              label: "Rate",
              value: rate === null ? "No price now" : `1 USDC for ${naira(Math.round(rate))}`,
            },
            {
              label: "Market cost, inside that rate",
              value:
                loss === null
                  ? "No price now"
                  : `${percent(loss, 2)}, and we stop at ${percent(MOST_LOSS, 0)}`,
            },
            {
              label: "LINK's fee",
              value: fee === null ? "Shown by LINK" : fee === 0 ? "None listed" : naira(fee),
            },
            { label: "Smallest withdrawal", value: naira(smallest) },
            { label: "Largest for now", value: `${maximum} USDC` },
            { label: "Identity check", value: "By LINK, on its own pages" },
          ]}
        />
        <p className="border-t border-line pt-3 text-[13px] text-slate">
          LINK&apos;s terms and Stellar&apos;s market at {checked.format(checkedAt * 1000)} UTC.
          LINK confirms its fee before you send anything.
        </p>
      </div>
    </section>
  );
}

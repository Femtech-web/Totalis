import { HEADING, SECTION, Status } from "@/components/site/page";
import { Facts } from "@/components/ui/disclosure";
import { percent } from "@/lib/format";
import { MOST_LOSS, type NairaTerms } from "@/lib/payout";

export function NairaRoute({ terms: { open, smallest, cost, rate, loss } }: { terms: NairaTerms }) {
  return (
    <section
      className={`${SECTION} grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]`}
      aria-labelledby="naira"
    >
      <div>
        <h2 id="naira" className={HEADING}>
          Naira is next
        </h2>
        <p className="mt-4 max-w-[46ch] text-slate">
          LINK pays Nigerian bank accounts in exchange for NGNC, its naira token on Stellar. It
          speaks the same open standard as the provider above, so the steps are the same.
        </p>
        <p className="mt-4 max-w-[46ch] text-slate">
          The steps are built and LINK accepts our sign-in. It works only with real money and checks
          each merchant itself. Few people sell NGNC, so buying enough for its smallest payout has
          lost more than we allow. So we have not run one.
        </p>
      </div>
      <div>
        <Facts
          rows={[
            { label: "Status in Totalis", value: <Status of="closed" /> },
            {
              label: "LINK accepts cash outs",
              value: open === null ? "No answer" : open ? "Yes, says LINK today" : "Not today",
            },
            { label: "Smallest payout", value: `${smallest.toLocaleString("en")} NGN` },
            {
              label: "USDC to buy that much NGNC now",
              value: cost === null ? "Nobody is selling" : `${cost.toFixed(2)} USDC`,
            },
            ...(rate === null
              ? []
              : [
                  {
                    label: "Rate at that size",
                    value: `1 USDC for ${Math.round(rate).toLocaleString("en")} NGN`,
                  },
                ]),
            ...(loss === null
              ? []
              : [
                  {
                    label: "Lost to a thin market",
                    value: `${percent(loss)}${loss > MOST_LOSS ? ", so our checkout would refuse it" : ""}`,
                  },
                ]),
            { label: "Identity check", value: "By LINK, on its own pages" },
          ]}
        />
        <p className="border-t border-line pt-3 text-[13px] text-slate">
          Read from LINK and the Stellar mainnet market within the last five minutes. LINK&apos;s
          own fee is shown on its page and not included here.
        </p>
      </div>
    </section>
  );
}

import {
  candidatePaths,
  cheapestRoute,
  DEFAULT_MAX_LOSS_BPS,
  fairRate,
  formatAmount,
  loadAnchor,
  loadMarket,
  NETWORKS,
  ONE,
  PAYOUT_PROVIDERS,
} from "@totalis/core";
import { HEADING, SECTION, Status } from "@/components/site/page";
import { Facts } from "@/components/ui/disclosure";
import { percent } from "@/lib/format";
import { cached } from "@/server/cached";

const network = NETWORKS.mainnet;
const link = PAYOUT_PROVIDERS.find(({ id }) => id === "link")!;

/** Asks LINK and the mainnet market the real questions, and stops there. */
async function readNaira() {
  const [anchor, market] = await Promise.all([
    loadAnchor(network, link).catch(() => null),
    loadMarket(network, [network.circleUsdc], link.asset).catch(() => null),
  ]);
  const smallest = anchor?.minimum ?? 10_000n * ONE;
  const usdc = network.circleUsdc;
  const route =
    market && cheapestRoute(market, candidatePaths(usdc, link.asset, network.hubs), smallest);
  const best = market && fairRate(market, usdc, link.asset, network.hubs);
  const loss = route && best ? 1 - Number(smallest) / (Number(route.cost) * best) : 0;
  return { open: anchor?.open ?? null, smallest, cost: route?.cost ?? null, loss };
}

export async function NairaRoute() {
  const { open, smallest, cost, loss } = await cached("naira", 300, readNaira);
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
          The steps are built and LINK accepts our sign-in, but it is not switched on. LINK works
          only with real money and checks each merchant itself, so we have not run a payout yet.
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
            { label: "Smallest payout", value: `${formatAmount(smallest, 0)} NGN` },
            {
              label: "USDC to buy that much NGNC now",
              value: cost ? `${formatAmount(cost)} USDC` : "Nobody is selling",
            },
            ...(cost
              ? [
                  {
                    label: "Lost to a thin market",
                    value: `${percent(loss)}${loss * 10_000 > DEFAULT_MAX_LOSS_BPS ? ", so our checkout would refuse it" : ""}`,
                  },
                ]
              : []),
          ]}
        />
        <p className="border-t border-line pt-3 text-[13px] text-slate">
          Read from LINK and the Stellar mainnet market within the last five minutes. LINK&apos;s
          own fee is not included.
        </p>
      </div>
    </section>
  );
}

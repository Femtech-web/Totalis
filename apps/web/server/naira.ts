import "server-only";
import {
  getJson,
  loadAnchor,
  loadMarket,
  NETWORKS,
  ONE,
  PAYOUT_PROVIDERS,
  planPurchase,
  type Anchor,
} from "@totalis/core";
import type { NairaTerms } from "@/lib/payout";
import { cached } from "./cached";

const network = NETWORKS.mainnet;
const link = PAYOUT_PROVIDERS.find(({ id }) => id === "link")!;
/** Used only when LINK does not answer. */
const USUAL_MINIMUM = 10_000n * ONE;
const FRESH_SECONDS = 300;

const units = (amount: bigint) => Number(amount) / Number(ONE);

/** What LINK says it charges. It confirms the figure on its own page before money is sent. */
async function readFee({ transferUrl }: Anchor, amount: number): Promise<number | null> {
  const query = `operation=withdraw&asset_code=NGNC&amount=${amount}`;
  const { fee } = await getJson<{ fee?: number }>(`${transferUrl}/fee?${query}`);
  return typeof fee === "number" ? fee : null;
}

/** Asks LINK and the mainnet market the real questions, and stops there. */
export const readNaira = (): Promise<NairaTerms> =>
  cached("naira:2", FRESH_SECONDS, async () => {
    const usdc = network.circleUsdc;
    const hubs = link.hubs!;
    const [anchor, market] = await Promise.all([
      loadAnchor(network, link).catch(() => null),
      loadMarket({ ...network, hubs }, [usdc], link.asset).catch(() => null),
    ]);
    const smallest = anchor?.minimum ?? USUAL_MINIMUM;
    const purchase = market && planPurchase(market, usdc, link.asset, smallest, hubs);
    return {
      open: anchor?.open ?? null,
      smallest: units(smallest),
      fee: anchor && (await readFee(anchor, units(smallest)).catch(() => null)),
      cost: purchase && units(purchase.expected),
      rate: purchase && units(smallest) / units(purchase.expected),
      loss: purchase && purchase.loss,
      checkedAt: Math.floor(Date.now() / 1000),
    };
  });

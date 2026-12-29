import {
  ONE,
  purchasingPower,
  quoteFrom,
  type AssetId,
  type Holding,
  type MarketSnapshot,
  type NetworkConfig,
  type Quote,
  type Stroops,
  type SupportedAsset,
  type Wallet,
} from "@totalis/core";
import { isInvestment } from "./assets";
import { money } from "./format";

export type GroupId = "ready" | "convert" | "claim" | "invest" | "stuck";

export interface PowerRow {
  key: string;
  asset: SupportedAsset;
  /** What the wallet holds of it, or could use of it. */
  amount: Stroops;
  /** What it could deliver to a merchant in one payment. Null when it can deliver nothing. */
  delivers: Stroops | null;
  note: string | null;
}

export interface Power {
  /** Without touching an investment, exactly as checkout starts. */
  quote: Quote;
  /** With the customer's agreement to sell. The same as `quote` when there is nothing to sell. */
  selling: Quote;
  groups: Record<GroupId, PowerRow[]>;
}

/** Below a cent, a balance is dust and not something to pay with. */
const DUST: Stroops = ONE / 100n;

/** Sorts what a wallet holds by what it can really do, using the planner checkout uses. */
export function describePower(
  network: NetworkConfig,
  wallet: Wallet,
  market: MarketSnapshot,
  settlement: AssetId,
  amount: Stroops,
): Power {
  const investments = wallet.holdings.filter(({ asset }) => isInvestment(asset));
  const options = { sponsored: true };
  const selling = quoteFrom(network, wallet, market, settlement, amount, options);
  const quote = investments.length
    ? quoteFrom(network, wallet, market, settlement, amount, {
        ...options,
        excluded: new Set(investments.map(({ asset }) => asset.id)),
      })
    : selling;

  const reach = (asset: AssetId, spendable: Stroops) =>
    purchasingPower(market, [{ asset, spendable }], settlement, { hubs: network.hubs });

  const groups: Power["groups"] = { ready: [], convert: [], claim: [], invest: [], stuck: [] };
  for (const holding of selling.holdings) {
    if (holding.balance === 0n) continue;
    const { asset, spendable } = holding;
    const delivers = reach(asset.id, spendable);
    const row = { key: asset.id, asset, amount: spendable, delivers, note: setAside(holding) };
    if (delivers < DUST) {
      groups.stuck.push({
        ...row,
        amount: holding.balance,
        delivers: null,
        note: whyStuck(holding),
      });
    } else if (asset.id === settlement) groups.ready.push(row);
    else if (isInvestment(asset)) groups.invest.push(row);
    else groups.convert.push(row);
  }
  for (const { id, asset, amount: waiting } of wallet.claimables) {
    const delivers = reach(asset.id, waiting);
    groups.claim.push({
      key: id,
      asset,
      amount: waiting,
      delivers: delivers < DUST ? null : delivers,
      note: null,
    });
  }
  return { quote, selling, groups };
}

function setAside({ asset, reserved, committed }: Holding): string | null {
  const parts = [
    reserved > 0n && `${money(reserved, asset.id)} more is reserved by Stellar`,
    committed > 0n && `${money(committed, asset.id)} more is in open offers`,
  ].filter(Boolean);
  return parts.length ? `${parts.join(", ")}.` : null;
}

function whyStuck(holding: Holding & { value: number | null }): string {
  const { asset, authorized, spendable, value } = holding;
  if (!authorized) return "Its issuer has not approved this account to move it.";
  if (spendable === 0n) return setAside(holding) ?? "None of it can be spent.";
  if (asset.restricted)
    return "Nobody is buying it on the open market. Only its issuer redeems it.";
  if (value === null) return "Nobody is buying it on Stellar's market right now.";
  if (value < Number(DUST)) return "Too little to pay with.";
  return "The only buyers offer far below its value, so checkout refuses to sell it.";
}

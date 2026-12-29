import { countUnlisted, loadAccount, readHoldings, type Holding } from "../accounts/account";
import { loadClaimables, type Claimable } from "../accounts/claimable";
import { maximum, parseAmount, type Stroops } from "../amounts";
import { NATIVE, type AssetId } from "../assets/asset";
import { isInvestment } from "../assets/registry";
import { TotalisError } from "../errors";
import { feeAllowance, QUOTE_SECONDS, type Payer } from "../execution/build";
import { loadMarket } from "../market/horizon";
import type { MarketSnapshot } from "../market/snapshot";
import type { NetworkConfig } from "../network";
import {
  fairRate,
  planPayment,
  purchasingPower,
  type FundingSource,
  type PlanResult,
} from "./plan";

export interface Wallet {
  payer: Payer;
  holdings: Holding[];
  claimables: Claimable[];
  /** Balances in assets we do not recognise. They are never priced or spent. */
  unlisted?: number;
}

export interface PricedHolding extends Holding {
  /** Fair value of the spendable balance, in the settlement asset. Null without a market. */
  value: number | null;
}

export interface Quote {
  settlement: AssetId;
  amount: Stroops;
  wallet: Wallet;
  holdings: PricedHolding[];
  sources: FundingSource[];
  result: PlanResult;
  /** Everything the wallet could deliver to the merchant, after spread, depth and limits. */
  reachable: Stroops;
  market: MarketSnapshot;
  expiresAt: number;
}

export interface QuoteOptions {
  excluded?: ReadonlySet<AssetId>;
  includeClaimables?: boolean;
  /** True when someone else pays the network fee, so no XLM has to be held back for it. */
  sponsored?: boolean;
  /** XLM the payment itself will lock, for example by opening a trustline. */
  reserve?: Stroops;
}

export async function loadWallet(network: NetworkConfig, address: string): Promise<Wallet> {
  const account = await loadAccount(network, address);
  if (!account) {
    throw new TotalisError("account_not_found", "This account has not been funded yet.");
  }
  const holdings = readHoldings(account, network.assets);
  const now = Math.floor(Date.now() / 1000);
  const claimables = await loadClaimables(
    network,
    address,
    new Set(holdings.map(({ asset }) => asset.id)),
    { from: now, until: now + QUOTE_SECONDS },
  );
  return {
    payer: { address, sequence: account.sequence },
    holdings,
    claimables,
    unlisted: countUnlisted(account, network.assets),
  };
}

/** Pure given its inputs: the same wallet and market always produce the same quote. */
export function quoteFrom(
  network: NetworkConfig,
  wallet: Wallet,
  market: MarketSnapshot,
  settlement: AssetId,
  amount: Stroops,
  options: QuoteOptions = {},
): Quote {
  const excluded = options.excluded ?? new Set<AssetId>();
  const fee = options.sponsored
    ? 0n
    : feeAllowance(wallet.holdings.length, wallet.claimables.length);
  const sources = wallet.holdings
    .filter(({ asset }) => !excluded.has(asset.id))
    .map(({ asset, spendable }) => ({
      asset: asset.id,
      spendable:
        asset.id === NATIVE ? maximum(spendable - fee - (options.reserve ?? 0n), 0n) : spendable,
    }));
  const claimables = options.includeClaimables === false ? [] : wallet.claimables;
  const planOptions = {
    hubs: network.hubs,
    lastResort: new Set(
      wallet.holdings.filter(({ asset }) => isInvestment(asset)).map(({ asset }) => asset.id),
    ),
    claimables: claimables
      .filter(({ asset }) => !excluded.has(asset.id))
      .map(({ id, asset, amount: waiting, needsTrustline }) => ({
        id,
        asset: asset.id,
        amount: waiting,
        needsTrustline,
      })),
  };
  return {
    settlement,
    amount,
    wallet,
    market,
    sources,
    holdings: wallet.holdings
      .map((holding) => {
        const rate = fairRate(market, holding.asset.id, settlement, network.hubs);
        return { ...holding, value: rate === null ? null : Number(holding.spendable) * rate };
      })
      .sort(
        (a, b) =>
          Number(b.asset.id === settlement) - Number(a.asset.id === settlement) ||
          (b.value ?? 0) - (a.value ?? 0),
      ),
    result: planPayment(market, sources, settlement, amount, planOptions),
    reachable: purchasingPower(market, sources, settlement, planOptions),
    expiresAt: market.takenAt / 1000 + QUOTE_SECONDS,
  };
}

export async function quotePayment(
  network: NetworkConfig,
  address: string,
  settlement: AssetId,
  amount: string,
  options: QuoteOptions = {},
): Promise<Quote> {
  const wallet = await loadWallet(network, address);
  const assets = new Set([
    ...wallet.holdings.map(({ asset }) => asset.id),
    ...wallet.claimables.map(({ asset }) => asset.id),
  ]);
  const market = await loadMarket(network, [...assets], settlement);
  return quoteFrom(network, wallet, market, settlement, parseAmount(amount), options);
}

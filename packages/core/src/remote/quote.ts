import { BASE_RESERVE } from "../accounts/account";
import { parseAmount, type Stroops } from "../amounts";
import type { MarketSnapshot } from "../market/snapshot";
import type { NetworkConfig } from "../network";
import { quoteFrom, type Quote, type QuoteOptions, type Wallet } from "../planning/quote";
import type { PaymentRequest } from "../requests/request";
import { conversionLegs } from "./build";

export interface RemoteQuote extends Quote {
  deliveryFee: Stroops;
  needsTrustline: boolean;
  /** One when the payer already holds the USDC, two when something is converted first. */
  approvals: 1 | 2;
}

export const isRemoteQuote = (quote: Quote | RemoteQuote): quote is RemoteQuote =>
  "deliveryFee" in quote;

/** Plans for the full amount plus Circle's delivery fee, all gathered in USDC on Stellar. */
export function quoteRemote(
  network: NetworkConfig,
  wallet: Wallet,
  market: MarketSnapshot,
  request: PaymentRequest,
  deliveryFee: Stroops,
  options: QuoteOptions = {},
): RemoteQuote {
  const needsTrustline = !wallet.holdings.some(({ asset }) => asset.id === request.asset);
  const quote = quoteFrom(
    network,
    wallet,
    market,
    request.asset,
    parseAmount(request.amount) + deliveryFee,
    { ...options, reserve: needsTrustline ? BASE_RESERVE : 0n },
  );
  const converting = quote.result.ok && conversionLegs(quote.result.plan) !== null;
  return { ...quote, deliveryFee, needsTrustline, approvals: converting ? 2 : 1 };
}

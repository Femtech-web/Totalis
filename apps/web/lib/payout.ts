import { DEFAULT_MAX_LOSS_BPS } from "@totalis/core";

/** What a naira payout would take right now, read from the provider and the market. */
export interface NairaTerms {
  /** Whether the provider says it is paying out. Null when it did not answer. */
  open: boolean | null;
  /** The provider's smallest payout, in naira. */
  smallest: number;
  /** USDC needed to buy that much, or null when nobody is selling. */
  cost: number | null;
  /** Naira per USDC at that size. */
  rate: number | null;
  /** Share of the money lost against the best price, because the market is thin. */
  loss: number | null;
}

export const MOST_LOSS = DEFAULT_MAX_LOSS_BPS / 10_000;

/** Every reason a payout cannot be made under our own rules. Empty when it can. */
export function payoutProblems(
  { open, smallest, cost, loss }: NairaTerms,
  pilotMaximum: number,
): string[] {
  const naira = `${smallest.toLocaleString("en")} NGN`;
  return [
    open === null && "LINK, the provider, is not answering.",
    open === false && "LINK, the provider, is not paying out today.",
    cost === null && `Nobody is selling ${naira} on Stellar's market right now.`,
    cost !== null &&
      cost > pilotMaximum &&
      `The smallest payout is ${naira}, about ${cost.toFixed(2)} USDC. Our pilot stops at ${pilotMaximum} USDC.`,
    loss !== null &&
      loss > MOST_LOSS &&
      `Buying that much NGNC loses ${(loss * 100).toFixed(1)}% to a thin market. We refuse anything over ${(MOST_LOSS * 100).toFixed(0)}%.`,
  ].filter((reason): reason is string => Boolean(reason));
}

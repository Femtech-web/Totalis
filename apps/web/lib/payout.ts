import { DEFAULT_MAX_LOSS_BPS } from "@totalis/core";

/** What a naira withdrawal takes right now, read from the provider and the market. */
export interface NairaTerms {
  /** Whether the provider says it is paying out. Null when it did not answer. */
  open: boolean | null;
  /** The provider's smallest withdrawal, in naira. */
  smallest: number;
  /** The provider's listed fee at that size, in naira. Null when it did not say. */
  fee: number | null;
  /** USDC needed to buy that much, or null when nobody is selling. */
  cost: number | null;
  /** Naira per USDC at that size. */
  rate: number | null;
  /** Share of the money lost against the fair price, because the market is thin. */
  loss: number | null;
  /** Seconds since 1970. */
  checkedAt: number;
}

export const MOST_LOSS = DEFAULT_MAX_LOSS_BPS / 10_000;

export interface NairaAvailability {
  /** Whether an invited account that holds NGNC could withdraw now. */
  open: boolean;
  /** Whether we would also buy the NGNC for it. */
  buying: boolean;
  reasons: string[];
}

/** Whether a withdrawal fits our own rules, and every reason it does not. */
export function nairaAvailability(
  { open, smallest, cost, loss }: NairaTerms,
  pilotMaximum: number | null,
): NairaAvailability {
  const naira = `${smallest.toLocaleString("en")} NGN`;
  const blocked = [
    pilotMaximum === null &&
      "Real-money payments are not open yet, and withdrawals open with them.",
    open === null && "LINK, the provider, is not answering.",
    open === false && "LINK, the provider, is not paying out today.",
    cost === null && `Nobody is selling ${naira} on Stellar's market right now.`,
    cost !== null &&
      pilotMaximum !== null &&
      cost > pilotMaximum &&
      `The smallest withdrawal, ${naira}, costs ${cost.toFixed(2)} USDC. The current limit is ${pilotMaximum} USDC.`,
  ].filter((reason): reason is string => Boolean(reason));
  const thin =
    loss !== null &&
    loss > MOST_LOSS &&
    `Buying ${naira} would lose ${(loss * 100).toFixed(2)}% to a thin market. We stop at ${(MOST_LOSS * 100).toFixed(0)}%.`;
  return {
    open: blocked.length === 0,
    buying: blocked.length === 0 && !thin,
    reasons: thin ? [...blocked, thin] : blocked,
  };
}

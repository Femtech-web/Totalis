import { mulDivCeil, ONE, type Stroops } from "../amounts";
import type { AssetId } from "../assets/asset";
import type { FundingSource } from "../planning/plan";
import type { CreditMarket, CreditReserve } from "./types";

/** Blend liquidates below 1. New borrowing is never proposed below this much larger margin. */
export const TARGET_HEALTH = 1.6;
export const MINIMUM_HEALTH = 1.35;

export interface CreditPlan {
  poolId: string;
  poolName: string;
  settlement: AssetId;
  amount: Stroops;
  /** Settlement asset the customer already holds and spends first. */
  fromBalance: Stroops;
  borrow: Stroops;
  /** Newly locked collateral, or null when an existing position already covers the loan. */
  collateral: { asset: AssetId; amount: Stroops; price: number } | null;
  borrowApr: number;
  /** Estimated interest for 30 days at today's variable rate, in the settlement asset. */
  interest30Days: number;
  healthAfter: number;
  /** Drop in the value of all collateral at which the position could be liquidated. */
  priceDropToLiquidation: number;
  totalOwedAfter: Stroops;
  /** Further settlement asset that could be borrowed before reaching the minimum margin. */
  remainingCapacity: number;
}

export type CreditResult = { ok: true; plan: CreditPlan } | { ok: false; reason: string };

const units = (amount: Stroops) => Number(amount) / Number(ONE);

/**
 * Covers exactly the gap between what the customer holds in the settlement asset and the price.
 * Existing borrowing capacity is used first; new collateral is proposed only if it is needed.
 */
export function planCredit(
  market: CreditMarket,
  sources: readonly FundingSource[],
  settlement: AssetId,
  amount: Stroops,
): CreditResult {
  const debt = market.reserves.find((reserve) => reserve.asset?.id === settlement);
  if (!market.lending || !debt?.enabled) {
    return { ok: false, reason: "This lending pool is not offering loans right now." };
  }
  const held = sources.find((source) => source.asset === settlement)?.spendable ?? 0n;
  if (held >= amount) return { ok: false, reason: "Your balance already covers this payment." };
  const fromBalance = held > 0n ? held : 0n;
  const borrow = amount - fromBalance;
  if (borrow > debt.available) {
    return { ok: false, reason: "The lending pool does not have enough available to lend." };
  }

  const debtAfter = market.position.debtValue + units(borrow) * debt.price * debt.liabilityFactor;
  const existing = market.position.collateralValue;

  if (existing / debtAfter >= MINIMUM_HEALTH) {
    return { ok: true, plan: describe(market, debt, null, existing, debtAfter) };
  }

  const missing = debtAfter * TARGET_HEALTH - existing;
  const candidates = market.reserves
    .filter((reserve) => reserve.asset && reserve.asset.id !== settlement && reserve.enabled)
    .filter((reserve) => reserve.collateralFactor > 0)
    .flatMap((reserve) => {
      const spendable = sources.find(({ asset }) => asset === reserve.asset!.id)?.spendable ?? 0n;
      const needed = collateralNeeded(reserve, missing);
      return needed <= spendable && needed <= reserve.supplyRoom ? [{ reserve, needed }] : [];
    })
    .sort((a, b) => b.reserve.collateralFactor - a.reserve.collateralFactor);

  const chosen = candidates[0];
  if (!chosen) {
    return {
      ok: false,
      reason: "You do not hold enough eligible collateral to borrow this amount safely.",
    };
  }
  const added = units(chosen.needed) * chosen.reserve.price * chosen.reserve.collateralFactor;
  return { ok: true, plan: describe(market, debt, chosen, existing + added, debtAfter) };

  function describe(
    source: CreditMarket,
    reserve: CreditReserve,
    collateral: { reserve: CreditReserve; needed: Stroops } | null,
    collateralValue: number,
    debtValue: number,
  ): CreditPlan {
    const health = collateralValue / debtValue;
    const room = collateralValue / MINIMUM_HEALTH - debtValue;
    return {
      poolId: source.pool.id,
      poolName: source.pool.name,
      settlement,
      amount,
      fromBalance,
      borrow,
      collateral: collateral && {
        asset: collateral.reserve.asset!.id,
        amount: collateral.needed,
        price: collateral.reserve.price,
      },
      borrowApr: reserve.borrowApr,
      interest30Days: (units(borrow) * reserve.borrowApr * 30) / 365,
      healthAfter: health,
      priceDropToLiquidation: Math.max(0, 1 - 1 / health),
      totalOwedAfter: source.position.owed + borrow,
      remainingCapacity: Math.max(0, room / (reserve.price * reserve.liabilityFactor)),
    };
  }
}

export interface BorrowingCapacity {
  amount: Stroops;
  /** The one asset that would back it. Null when an existing position already does. */
  collateral: AssetId | null;
}

/**
 * The most a wallet could borrow at the margin `planCredit` insists on. It backs a loan with one
 * new asset at most, as that plan does, so a screen never promises more than checkout offers.
 */
export function borrowingCapacity(
  market: CreditMarket,
  sources: readonly FundingSource[],
  settlement: AssetId,
): BorrowingCapacity | null {
  const debt = market.reserves.find((reserve) => reserve.asset?.id === settlement);
  if (!market.lending || !debt?.enabled) return null;
  const { collateralValue, debtValue } = market.position;
  const perUnit = debt.price * debt.liabilityFactor;
  const borrowable = (value: number, health: number): Stroops => {
    const exact = Math.max(0, (value / health - debtValue) / perUnit);
    const amount = BigInt(Math.floor(exact * Number(ONE)));
    return amount < debt.available ? amount : debt.available;
  };
  let best: BorrowingCapacity = {
    amount: borrowable(collateralValue, MINIMUM_HEALTH),
    collateral: null,
  };
  for (const { asset, spendable } of sources) {
    const reserve = market.reserves.find((item) => item.asset?.id === asset);
    if (!reserve?.enabled || asset === settlement || reserve.collateralFactor <= 0) continue;
    const usable = spendable < reserve.supplyRoom ? spendable : reserve.supplyRoom;
    const added = units(usable) * reserve.price * reserve.collateralFactor;
    const amount = borrowable(collateralValue + added, TARGET_HEALTH);
    if (amount > best.amount) best = { amount, collateral: asset };
  }
  return best;
}

/** Rounded up to a hundredth of a unit, so the customer approves a readable number. */
function collateralNeeded(reserve: CreditReserve, value: number): Stroops {
  const perUnit = reserve.price * reserve.collateralFactor;
  const exact = BigInt(Math.ceil((value / perUnit) * Number(ONE)));
  const step = ONE / 100n;
  return mulDivCeil(exact, 1n, step) * step;
}

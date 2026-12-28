import { mulDivCeil, mulDivFloor, type Stroops } from "../amounts";
import type { AssetId } from "../assets/asset";

/** One resting offer: `amount` of the asset being received, at `n/d` units given per unit received. */
export interface Level {
  n: bigint;
  d: bigint;
  amount: Stroops;
}

export interface Pool {
  reserves: Record<AssetId, Stroops>;
  feeBps: bigint;
}

const POOL_BPS = 10_000n;

export const pairKey = (give: AssetId, receive: AssetId) => `${give}>${receive}`;
export const poolKey = (a: AssetId, b: AssetId) => [a, b].sort().join("|");

/**
 * Order books and liquidity pools at one moment, held locally in integers.
 *
 * Executing a hop consumes the liquidity it uses, so a second conversion in the same payment is
 * priced against what is left. Quoting each conversion separately would count shared depth twice.
 */
export class MarketSnapshot {
  constructor(
    private readonly books: Map<string, readonly Level[]> = new Map(),
    private readonly pools: Map<string, Pool> = new Map(),
    readonly takenAt: number = Date.now(),
  ) {}

  fork(): MarketSnapshot {
    return new MarketSnapshot(new Map(this.books), new Map(this.pools), this.takenAt);
  }

  setBook(give: AssetId, receive: AssetId, levels: readonly Level[]): void {
    this.books.set(pairKey(give, receive), levels);
  }

  setPool(a: AssetId, b: AssetId, pool: Pool): void {
    this.pools.set(poolKey(a, b), pool);
  }

  /** Units of `give` needed to receive exactly `receiveAmount` along `path`, consuming liquidity. */
  receiveExactly(path: readonly AssetId[], receiveAmount: Stroops): Stroops | null {
    let needed = receiveAmount;
    for (let hop = path.length - 1; hop > 0; hop--) {
      const cost = this.hopReceive(path[hop - 1]!, path[hop]!, needed);
      if (cost === null) return null;
      needed = cost;
    }
    return needed;
  }

  /** Units received at the end of `path` for `giveAmount`, consuming liquidity. */
  sendExactly(path: readonly AssetId[], giveAmount: Stroops): Stroops | null {
    let held = giveAmount;
    for (let hop = 1; hop < path.length; hop++) {
      const received = this.hopSend(path[hop - 1]!, path[hop]!, held);
      if (received === null || received <= 0n) return null;
      held = received;
    }
    return held;
  }

  /** Stellar fills a hop from the book or from the pool, whichever is better, never from both. */
  private hopReceive(give: AssetId, receive: AssetId, amount: Stroops): Stroops | null {
    if (amount <= 0n) return null;
    const book = this.takeFromBook(give, receive, amount);
    const pool = this.receiveFromPool(give, receive, amount);
    if (book && (!pool || book.cost <= pool.cost)) {
      this.books.set(pairKey(give, receive), book.rest);
      return book.cost;
    }
    if (pool) {
      this.pools.set(poolKey(give, receive), pool.after);
      return pool.cost;
    }
    return null;
  }

  private hopSend(give: AssetId, receive: AssetId, amount: Stroops): Stroops | null {
    if (amount <= 0n) return null;
    const book = this.sendToBook(give, receive, amount);
    const pool = this.sendToPool(give, receive, amount);
    if (book && (!pool || book.received >= pool.received)) {
      this.books.set(pairKey(give, receive), book.rest);
      return book.received;
    }
    if (pool) {
      this.pools.set(poolKey(give, receive), pool.after);
      return pool.received;
    }
    return null;
  }

  private takeFromBook(give: AssetId, receive: AssetId, amount: Stroops) {
    const levels = this.books.get(pairKey(give, receive)) ?? [];
    let remaining = amount;
    let cost = 0n;
    for (const [index, level] of levels.entries()) {
      if (level.amount >= remaining) {
        cost += mulDivCeil(remaining, level.n, level.d);
        const left = level.amount - remaining;
        const rest = levels.slice(index + 1);
        return { cost, rest: left > 0n ? [{ ...level, amount: left }, ...rest] : rest };
      }
      cost += mulDivCeil(level.amount, level.n, level.d);
      remaining -= level.amount;
    }
    return null;
  }

  private sendToBook(give: AssetId, receive: AssetId, amount: Stroops) {
    const levels = this.books.get(pairKey(give, receive)) ?? [];
    let remaining = amount;
    let received = 0n;
    for (const [index, level] of levels.entries()) {
      const levelCost = mulDivCeil(level.amount, level.n, level.d);
      if (levelCost >= remaining) {
        const taken = mulDivFloor(remaining, level.d, level.n);
        const left = level.amount - taken;
        const rest = levels.slice(index + 1);
        return {
          received: received + taken,
          rest: left > 0n ? [{ ...level, amount: left }, ...rest] : rest,
        };
      }
      received += level.amount;
      remaining -= levelCost;
    }
    return null;
  }

  private receiveFromPool(give: AssetId, receive: AssetId, amount: Stroops) {
    const pool = this.pools.get(poolKey(give, receive));
    if (!pool) return null;
    const x = pool.reserves[give] ?? 0n;
    const y = pool.reserves[receive] ?? 0n;
    if (x <= 0n || y <= amount) return null;
    const cost = mulDivCeil(x * amount, POOL_BPS, (y - amount) * (POOL_BPS - pool.feeBps));
    return {
      cost,
      after: { ...pool, reserves: { [give]: x + cost, [receive]: y - amount } },
    };
  }

  private sendToPool(give: AssetId, receive: AssetId, amount: Stroops) {
    const pool = this.pools.get(poolKey(give, receive));
    if (!pool) return null;
    const x = pool.reserves[give] ?? 0n;
    const y = pool.reserves[receive] ?? 0n;
    if (x <= 0n || y <= 0n) return null;
    const net = amount * (POOL_BPS - pool.feeBps);
    const received = (y * net) / (x * POOL_BPS + net);
    if (received <= 0n) return null;
    return {
      received,
      after: { ...pool, reserves: { [give]: x + amount, [receive]: y - received } },
    };
  }
}

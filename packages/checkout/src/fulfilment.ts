/**
 * Where you remember which payments you have already fulfilled. Put it in the database that holds
 * your orders: `claim` has to be atomic across all of your servers.
 */
export interface FulfilmentStore {
  /** Records the id and returns true, or returns false if it was already recorded. */
  claim(id: string): Promise<boolean>;
  /** Forgets the id, so that a failed fulfilment can be tried again. */
  release(id: string): Promise<void>;
}

/**
 * Runs `fulfil` for a payment once, however many confirmations arrive at the same time. Returns
 * whether this call was the one that ran it.
 *
 * If `fulfil` throws, the claim is released and the error is passed on, so the next confirmation
 * tries again. If your server stops half way the claim stays, which means a person has to look at
 * that order. We think that is better than shipping twice.
 */
export async function fulfilOnce(
  store: FulfilmentStore,
  id: string,
  fulfil: () => Promise<unknown>,
): Promise<boolean> {
  if (!(await store.claim(id))) return false;
  try {
    await fulfil();
    return true;
  } catch (error) {
    await store.release(id);
    throw error;
  }
}

/** For tests and single-process demos. It forgets everything when the process stops. */
export function memoryStore(): FulfilmentStore {
  const claimed = new Set<string>();
  return {
    claim: async (id) => !claimed.has(id) && Boolean(claimed.add(id)),
    release: async (id) => void claimed.delete(id),
  };
}

Messages from a browser prove nothing. `verifyPayment` reads the ledger, and answers `paid` only if this exact request was paid to your account, in your asset, in full.

## Ask the ledger

```ts Your server
const result = await totalis.verifyPayment(order.token, {
  amount: order.amount,
  reference: order.reference,
  hash, // optional: speeds it up when the checkout reported one
});
```

It asks for the amount and order number again on purpose. The request travels inside the link, so a customer could write their own for less and pay that. Comparing it with your records is what stops them, and `verifyPayment` throws when they differ.

| Status       | What to do                                                         |
| ------------ | ------------------------------------------------------------------ |
| `paid`       | Ship, once                                                         |
| `in_transit` | Wait and ask again. Only for [payments to Base](/docs/cross-chain) |
| `open`       | Nobody has paid yet                                                |
| `expired`    | Nobody paid in time, and now nobody can. Release the stock         |

## Ship it once

The customer's page, a retry and your own background job can all confirm the same order in the same moment. `fulfilOnce` runs your code for only one of them.

It needs a store whose `claim` is atomic across all your servers. A table with a unique key is enough:

```sql Postgres
create table fulfilments (
  payment_id text primary key,
  claimed_at timestamptz not null default now()
);
```

```ts Your server
import { fulfilOnce, type FulfilmentStore } from "@usetotalis/checkout";

const store: FulfilmentStore = {
  async claim(id) {
    const { rowCount } = await db.query(
      "insert into fulfilments (payment_id) values ($1) on conflict do nothing",
      [id],
    );
    return rowCount === 1;
  },
  async release(id) {
    await db.query("delete from fulfilments where payment_id = $1", [id]);
  },
};

const shipped = await fulfilOnce(store, result.id, () => ship(order));
```

If `ship` throws, the claim is released so the next confirmation can try again. If your server stops half way, the claim stays and a person has to look at that order. We think that is better than shipping twice.

`memoryStore()` is for tests. It forgets everything on restart, and each server would have its own.

## Check open orders later

Customers close windows and lose connections. Run this every few minutes until each order is `paid` or `expired`:

```ts A scheduled job
for (const order of await findOpenOrders()) {
  const result = await totalis.verifyPayment(order.token, order);
  if (result.status === "paid") {
    await fulfilOnce(store, result.id, () => ship(order));
  }
  if (result.status === "expired") await cancel(order);
}
```

## If someone pays twice

Stellar refuses a second payment from balances for the same request. A second one can still arrive in the cases listed in [Security and limits](/docs/security#paying-twice), mainly when it comes from Base. `duplicates` lists anything extra. That money is in your account and you owe it back to each `payer`.

Ship on the first `paid`, whatever `duplicates` says, and handle the extra payment as a refund.

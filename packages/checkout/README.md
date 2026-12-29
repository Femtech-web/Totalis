# @usetotalis/checkout

Asset-funded checkout for Stellar. Customers pay with eligible assets they already hold: one balance,
several together, part of an investment, credit, or USDC on Base. You receive exactly what you
request, in your own account.

There is no API key and nobody holds the money in between. Paying on Stellar is gasless: the checkout covers the
network fee.

> **Open to everyone on testnet**, with test money. Mainnet payments are limited to invited accounts
> while they are opened gradually. The settlement contract has not been independently audited and runs
> on testnet only. [What is open today](https://totalis.femdev.site/docs)

```bash
npm install @usetotalis/checkout
```

Needs Node 22 or newer on the server.

## 1. Create a payment, on your server

```ts
import { Totalis } from "@usetotalis/checkout";

export const totalis = new Totalis({
  network: "testnet",
  account: "G...", // your Stellar account. It must already accept USDC
  merchantName: "Halden Print Room",
});

const payment = totalis.createPayment({
  amount: "24.50", // a string, never a number
  title: "Tide Table, A3",
  reference: "HPR-1042", // your order number
});
```

Store `payment.token` with the order. Send the customer to `payment.url`, or open it from your page.

## 2. Open it, from your page

```ts
import { openCheckout } from "@usetotalis/checkout/browser";

button.onclick = async () => {
  const order = createOrder(); // your endpoint, returns a promise
  const outcome = await openCheckout(order.then(({ url }) => url));
  await confirmOrder(await order, outcome);
};
```

Pass the promise instead of waiting for it. Browsers only allow a window that opens during the click.

## 3. Confirm it, on your server

```ts
import { fulfilOnce } from "@usetotalis/checkout";

const result = await totalis.verifyPayment(order.token, {
  amount: order.amount, // from your database
  reference: order.reference, // from your database
});

if (result.status === "paid") {
  await fulfilOnce(store, result.id, () => ship(order));
}
```

| `status`     | Meaning                                                              |
| ------------ | -------------------------------------------------------------------- |
| `paid`       | You have the full amount. `hash`, `payer` and `paidAt` say how.      |
| `in_transit` | Only for payments to Base: the money has left but not arrived. Wait. |
| `open`       | Nobody has paid yet.                                                 |
| `expired`    | Nobody paid in time, and now nobody can.                             |

Never skip this step or fill it from the browser. A customer can write their own request for a
smaller amount and pay it. `verifyPayment` throws when the token is not the order you describe.

`fulfilOnce` needs a store with an atomic `claim`, such as an insert with a unique key. The
[documentation](https://totalis.femdev.site/docs/verify) has one for Postgres.

## Customers paying from Base

When you are paid in Circle's USDC on Stellar, the checkout also lets customers pay with USDC they hold
on Base. You change nothing. `payer` is then their Base address.

## Being paid on Base

```ts
import { baseAccount, Totalis } from "@usetotalis/checkout";

const totalis = new Totalis({
  network: "testnet",
  account: baseAccount("testnet", "0x..."),
});
```

The customer still pays from Stellar. Circle moves the USDC.

## More

[Documentation](https://totalis.femdev.site/docs) ·
[Source](https://github.com/Femtech-web/Totalis) ·
[Report a problem](https://github.com/Femtech-web/Totalis/issues)

# @totalis/checkout

Accept exact payments on Stellar from whatever balances your customer holds. The money goes straight
to your own account.

> Testnet only for now. Not yet on npm: use it from this repository.

## 1. Create the payment on your server

```ts
import { Totalis } from "@totalis/checkout";

export const totalis = new Totalis({
  checkoutUrl: "https://your-totalis-host",
  network: "testnet",
  account: "G...", // must already hold a trustline for the asset
  asset: "USDC:G...",
  merchantName: "Halden Print Room",
});

const payment = totalis.createPayment({
  amount: "24.50", // a string, never a number
  title: "Tide Table, A3",
  reference: "HPR-1042", // unique per order
});
```

Store `payment.token` with the order. Send the customer to `payment.url`, or open it from your page.

## 2. Open it from your page

```ts
import { openCheckout } from "@totalis/checkout/browser";

button.onclick = async () => {
  const order = createOrder(); // your endpoint, returns a promise
  const outcome = await openCheckout(order.then(({ url }) => url));
  await confirmOrder(await order, outcome);
};
```

Pass the promise instead of waiting for it. Browsers only allow a window that opens during the click.

Without a build step:

```html
<script src="https://your-totalis-host/embed.js" defer></script>
<button data-totalis-checkout="https://your-totalis-host/pay/...">Pay</button>
```

The button fires `totalis:paid` or `totalis:closed`.

## 3. Confirm on your server

```ts
const result = await totalis.verifyPayment(order.token, {
  amount: order.amount, // from your database
  reference: order.reference, // from your database
  hash, // optional, from the browser
});
```

`result.status` is `paid`, `open` or `expired`. When paid, `result.receipt` has the transaction hash,
the payer and what each balance contributed.

Never skip this step or fill it from the browser. A customer can write their own request for a smaller
amount and pay it. `verifyPayment` throws when the token is not the order you describe.

A customer may close the window right after approving, so check open orders again before they expire.

## Over HTTP

```
GET https://your-totalis-host/api/status?request=<token>
```

Compare the amount, asset, account and order number with your own records.

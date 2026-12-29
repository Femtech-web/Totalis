You need Node 22 or newer, and a Stellar testnet account that accepts USDC.

## 1. Prepare an account

Any Stellar wallet can make a testnet account. In the wallet, switch to testnet, fund the account with its faucet, then add this asset so the account can receive it:

```text Circle's USDC on Stellar testnet
USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
```

You only need the public address, the one that starts with `G`. Totalis never asks for a secret key, from you or from your customers.

## 2. Install the package

```bash Terminal
npm install @usetotalis/checkout
```

## 3. Create a payment on your server

The price must come from your server, never from the page.

```ts Your server
import { Totalis } from "@usetotalis/checkout";

export const totalis = new Totalis({
  network: "testnet",
  account: "G...", // your account
  merchantName: "Halden Print Room",
});

const payment = totalis.createPayment({
  amount: "24.50", // a string, never a number
  title: "Tide Table, A3",
  reference: "HPR-1042", // your order number
});
```

Save `payment.token` with the order, then return `payment.url` to the page.

## 4. Open the checkout

```ts Your page
import { openCheckout } from "@usetotalis/checkout/browser";

button.onclick = async () => {
  const order = createOrder(); // calls your server, returns a promise
  const outcome = await openCheckout(order.then(({ url }) => url));
  await confirmOrder(await order, outcome);
};
```

Pass the promise instead of waiting for it. Browsers only allow a window that opens during the click itself.

## 5. Confirm it on your server

```ts Your server
import { fulfilOnce } from "@usetotalis/checkout";

const result = await totalis.verifyPayment(order.token, {
  amount: order.amount, // from your database
  reference: order.reference, // from your database
});

if (result.status === "paid") {
  await fulfilOnce(store, result.id, () => ship(order));
}
```

`store` remembers what you have shipped. Use `memoryStore()` while testing, and [your database](/docs/verify#ship-it-once) after that.

## 6. Pay yourself

Open `payment.url` and connect a testnet wallet. If you would rather not set one up, [open a practice wallet](/try?wallet=split): it holds test money and cannot pay the invoice from any single balance.

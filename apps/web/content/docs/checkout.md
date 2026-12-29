The checkout is a page we host. It handles wallets, quotes, consent and receipts, so your site never touches a wallet.

## With a bundler

```ts Your page
import { openCheckout } from "@usetotalis/checkout/browser";

const outcome = await openCheckout(paymentUrl);

if (outcome.status === "paid") {
  await confirmOrder(order, outcome.hash);
}
```

Call it directly from a click handler. If your server still has to create the payment, pass the promise of its URL. If the browser blocks the window, the page goes to the checkout instead, and the customer returns through your `returnUrl`.

## With plain HTML

The script is about 1 KB. It opens the checkout for any element with the attribute, then fires an event on it.

```html Your page
<script src="https://totalis-checkout.vercel.app/embed.js" defer></script>

<button data-totalis-checkout="https://totalis-checkout.vercel.app/pay/...">Pay 24.50 USDC</button>

<script>
  document.addEventListener("totalis:paid", (event) => {
    confirmOrder(event.detail.hash);
  });
  document.addEventListener("totalis:closed", () => {
    // Closed without a result. It may still have been paid, so check on your server.
  });
</script>
```

## With a link

`payment.url` is an ordinary link. Put it in an email, an invoice or a QR code. It shows a receipt once it has been paid.

## Why a window and not a frame

Wallet extensions do not run reliably inside another site's frame, and customers should see whose page they are approving a payment on. The checkout refuses to be framed.

## A closed window is not a cancelled order

A customer can approve and close the window straight away. Treat the outcome as a hint for your page, and [ask the ledger](/docs/verify) from your server.

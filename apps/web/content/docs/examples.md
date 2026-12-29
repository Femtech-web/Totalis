## A complete shop

[Halden Print Room](https://totalis-storefront.vercel.app) is a small shop that sells three prints. It has its own server and its own design, and knows nothing about Totalis beyond the package. [Its source](https://github.com/Femtech-web/Totalis/tree/main/examples/storefront) is open. The integration is three files:

| File                              | What it does                               |
| --------------------------------- | ------------------------------------------ |
| `lib/totalis.ts`                  | Creates the client with the shop's account |
| `app/api/orders/route.ts`         | Looks up the price and creates a payment   |
| `app/api/orders/confirm/route.ts` | Verifies the payment and prints once       |

## Next.js

```ts app/api/orders/route.ts
import { totalis } from "@/lib/totalis";

export async function POST(request: Request) {
  const { productId } = await request.json();
  const product = await findProduct(productId); // the price is yours, not the browser's
  const order = await createOrder(product);
  const payment = totalis.createPayment({
    amount: product.price,
    title: product.name,
    reference: order.id,
  });
  await saveToken(order.id, payment.token);
  return Response.json({ id: order.id, url: payment.url });
}
```

Confirm on your server, and ship once. The customer's page can call this as often as it likes:

```ts app/api/orders/confirm/route.ts
import { fulfilOnce } from "@usetotalis/checkout";
import { store } from "@/lib/fulfilment"; // your database, see "Ship it once"
import { totalis } from "@/lib/totalis";

export async function POST(request: Request) {
  const { id, hash } = await request.json();
  const order = await findOrder(id);
  const result = await totalis.verifyPayment(order.token, {
    amount: order.amount, // from your records, never from the page
    reference: order.id,
    hash, // optional, makes the lookup faster
  });
  if (result.status === "paid") {
    await fulfilOnce(store, result.id, () => ship(order));
  }
  return Response.json({ status: result.status });
}
```

`fulfilOnce` ships for one confirmation only, even when several arrive together. [How to write the store](/docs/verify#ship-it-once).

## Express

```ts server.ts
app.post("/orders/:id/confirm", async (req, res) => {
  const order = await findOrder(req.params.id);
  const result = await totalis.verifyPayment(order.token, {
    amount: order.amount,
    reference: order.id,
    hash: req.body.hash, // optional, makes the lookup faster
  });
  if (result.status === "paid") {
    await fulfilOnce(store, result.id, () => ship(order));
  }
  res.json({ status: result.status });
});
```

## An invoice without a website

Create a link on the [request page](/app) and send it to your customer. Open the same link later to see whether it was paid.

## Python

The [HTTP API](/docs/http-api#python) page creates and verifies a payment with the standard library.

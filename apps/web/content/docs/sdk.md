```bash Terminal
npm install @usetotalis/checkout
```

`@usetotalis/checkout` runs on your server. `@usetotalis/checkout/browser` runs on your page. Both are ES modules with types. The server part needs Node 22 or newer.

## `new Totalis(options)`

The client holds no secret and keeps no state.

| Option         | Type                       | Meaning                                                                                                     |
| -------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `network`      | `"testnet"` or `"mainnet"` | Mainnet links can be created, but only [pilot accounts](/docs/configuration#the-mainnet-pilot) can pay them |
| `account`      | `string`                   | Your Stellar address, or `baseAccount(...)`                                                                 |
| `asset`        | `string`, optional         | `"USDC"` for Circle's own USDC, `"native"` for XLM, or `"CODE:ISSUER"`. USDC if left out                    |
| `merchantName` | `string`, optional         | Shown at checkout. Up to 60 characters                                                                      |
| `checkoutUrl`  | `string`, optional         | Your own copy of the checkout, if you [host one](/docs/configuration)                                       |

## `createPayment(payment)`

Runs instantly, without a network call.

| Field              | Type               | Meaning                                                                   |
| ------------------ | ------------------ | ------------------------------------------------------------------------- |
| `amount`           | `string`           | Such as `"24.50"`. Up to seven decimals, or six when you are paid on Base |
| `title`            | `string`           | What the customer is paying for. Up to 120 characters                     |
| `reference`        | `string`           | Your order number. Up to 64 characters                                    |
| `expiresInSeconds` | `number`, optional | One day if left out. At most 90 days                                      |
| `returnUrl`        | `string`, optional | Where to send the customer afterwards. Must be https                      |

It returns:

| Field       | Meaning                                             |
| ----------- | --------------------------------------------------- |
| `id`        | Identifies this payment on the ledger               |
| `token`     | Every term of the payment. Store it with your order |
| `url`       | Where to send the customer                          |
| `expiresAt` | Unix seconds                                        |

## `verifyPayment(token, expected)`

`expected` is `{ amount, reference, hash? }`, from your own records. It returns one of:

```ts PaymentResult
type PaymentResult =
  | {
      status: "paid";
      id: string;
      hash: string; // the Stellar transaction that paid
      payer: string; // a Stellar account, or "eip155:84532:0x..." when paid from Base
      received: string; // exactly what you asked for. From Base, never less
      paidAt: string;
      settledOn: string; // "Stellar" or "Base Sepolia"
      final: boolean; // false while the other chain could still reorganise
      receipt?: PaymentReceipt; // what each balance contributed, on Stellar
      delivery?: RemoteReceipt; // both transactions, for Base
      duplicates: PaymentReceipt[]; // extra payments you owe back
    }
  | { status: "in_transit"; id: string; delivery: RemoteReceipt }
  | { status: "open"; id: string }
  | { status: "expired"; id: string };
```

It throws a [`TotalisError`](/docs/errors#error-codes) with the code `invalid_request` when the token does not match what you expect.

## `baseAccount(network, address)`

Turns an address on Base into the form `account` expects, and catches typing mistakes.

```ts Your server
const totalis = new Totalis({
  network: "testnet",
  account: baseAccount("testnet", "0x..."),
});
```

## `fulfilOnce(store, id, fulfil)`

Runs `fulfil` once per payment, however many confirmations arrive together. Returns whether this call was the one that ran it. [How to write a store](/docs/verify#ship-it-once).

## `openCheckout(url)`

From `@usetotalis/checkout/browser`. Takes a URL or a promise of one. Resolves to `{ status: "paid", requestId, hash }` or `{ status: "closed" }`.

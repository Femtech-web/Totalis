Your customer pays on Stellar from any mix of balances. You receive USDC on Base. [Circle's transfer protocol](https://developers.circle.com/cctp) burns the USDC on one chain and issues it on the other, so there is no wrapped token and no pool to trust.

This runs on Stellar testnet and Base Sepolia.

## Set it up

```ts Your server
import { baseAccount, Totalis } from "@usetotalis/checkout";

const totalis = new Totalis({
  network: "testnet",
  account: baseAccount("testnet", "0x..."),
});
```

Everything else stays the same. Amounts can have six decimals instead of seven, because that is what USDC has on Base.

## What the customer does

If they already hold enough USDC, they approve once. If not, they approve twice: first to convert what they hold into USDC, then to send it.

These are two transactions, and we do not pretend otherwise. If the second one never happens, the customer has USDC in their own wallet, and nothing is lost. Opening the same link again continues from there.

The customer pays Circle's delivery fee, about 0.06 USDC when we measured it. It is shown before they approve. You receive the full amount.

## Wait for `paid`

```ts Your server
const result = await totalis.verifyPayment(order.token, order);

if (result.status === "in_transit") {
  // It left the customer. You do not have it yet. Ask again shortly.
}
if (result.status === "paid") {
  // Base shows the full amount in your account.
}
```

The money leaving Stellar is not the same as you being paid. `paid` means we found the matching payment on Base itself. In our runs this took about 20 seconds.

`result.final` is false for roughly 20 minutes, while Base could in theory still reorganise. For large orders, wait until it is true.

## If it does not arrive

Once Circle has signed for a payment, anyone can deliver it, and it can only go to your address. If the usual delivery does not happen, the payment page offers a button that finishes it from any wallet on Base.

Nothing can call the money back after it leaves Stellar.

## Not available

Paying from Base to a merchant on Stellar is not built.

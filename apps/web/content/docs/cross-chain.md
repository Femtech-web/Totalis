Money can cross between Stellar and Base in both directions. [Circle's transfer protocol](https://developers.circle.com/cctp) burns the USDC on one chain and issues it on the other, so there is no wrapped token and no pool to trust.

| You are paid on | The customer pays from                             | What you do                     | Testnet | Mainnet                                         |
| --------------- | -------------------------------------------------- | ------------------------------- | ------- | ----------------------------------------------- |
| Stellar         | USDC on Base, from MetaMask, OKX or another wallet | Nothing. The checkout offers it | Open    | [Invited accounts](/docs/configuration#mainnet) |
| Base            | Any mix of balances on Stellar                     | Use a Base address as `account` | Open    | Not available until the contract is audited     |

**These payments are not one transaction.** A payment that stays on Stellar happens in full or not at all, in about five seconds. One that crosses leaves the first network, then arrives on the second, usually within a minute. Ship when it has arrived, which is what `paid` means.

Networks cannot be mixed up. A Base address in a request carries its network's number, and a testnet request can only be paid from testnets.

## Be paid on Base

```ts Your server
import { baseAccount, Totalis } from "@usetotalis/checkout";

const totalis = new Totalis({
  network: "testnet",
  account: baseAccount("testnet", "0x..."),
});
```

Your customer still pays on Stellar from any mix of balances. Everything else stays the same. Amounts can have six decimals instead of seven, because that is what USDC has on Base.

### What the customer does

If they already hold enough USDC, they approve once. If not, they approve twice: first to convert what they hold into USDC, then to send it.

These are two transactions. If the second one never happens, the customer has USDC in their own wallet, and nothing is lost. Opening the same link again continues from there.

The customer pays Circle's delivery fee, which follows the gas price and is usually a few cents. It is shown before they approve. You receive the full amount.

### Wait for `paid`

```ts Your server
const result = await totalis.verifyPayment(order.token, order);

if (result.status === "in_transit") {
  // It left the customer. You do not have it yet. Ask again shortly.
}
if (result.status === "paid") {
  // Base shows the full amount in your account.
}
```

The money leaving Stellar is not the same as you being paid. `paid` means we found the matching payment on Base itself, usually after about 20 seconds.

`result.final` is false for roughly 20 minutes, while Base could in theory still reorganise. For large orders, wait until it is true.

### If it does not arrive

Once Circle has signed for a payment, anyone can deliver it, and it can only go to your address. If the usual delivery does not happen, the payment page offers a button that finishes it from any wallet on Base.

Nothing can call the money back after it leaves Stellar.

## Be paid on Stellar, from Base

When you ask for Circle's USDC on Stellar, the checkout also offers **Pay with USDC on Base**. You change nothing.

1. The customer connects an Ethereum wallet. The first payment needs two approvals: one lets Circle's contract take this exact amount, the other pays.
2. Circle signs for the USDC that left Base.
3. Our server sends the last transaction on Stellar and pays its fee. Circle's contract there issues the USDC to your account in the same step.

The customer pays Circle's fee of about 0.013% and a little ETH for gas. You receive the full amount, and sometimes a tiny fraction of a cent of the fee that Circle did not need.

`verifyPayment` returns `paid` once the money is in your Stellar account. `payer` is then the customer's Base address, and `receipt.method` is `"bridge"`. Until that moment the order stays `open`, because nothing about it is on Stellar yet.

Your account and the order's id are inside what Circle signs, so the money cannot be redirected and anyone may deliver it.

### What to know

- **Paying twice is possible.** Stellar refuses a second payment for the same request, but Base does not know about it. The checkout looks for an earlier payment first, and cannot see one that is still on its way. `verifyPayment` lists anything extra under `duplicates`, so you can return it.
- **Late still counts.** Money that has left Base cannot be called back, so it is accepted even if the request expired on the way. Compare `paidAt` if that matters to you.
- **Closing the page is fine.** Our server finishes the payment by itself. If the browser is closed before the server hears about it, the server finds the payment in Base's public log and delivers it. Opening the link again shows where it is.
- Use version 0.2.0 or newer of the SDK. Older versions do not recognise these payments.

# How Totalis is built

![System design: the merchant's site, the Totalis checkout and Stellar](media/system-design.png)

## The request is the record

There is no database. A payment request is eleven fields, written in a fixed order as a JSON array and
encoded into the link:

```
version, network, to, asset, amount, title, reference, expiresAt, nonce, merchantName, returnUrl
```

Its id is `sha256("totalis:request:v1:" + json)`. That id travels inside the payment, as the memo of a
classic transaction or as an argument of the contract call. Changing any term changes the id, so a
payment can only ever match the exact request it was made for.

Two consequences:

- Anyone can check a payment without asking us.
- A link proves nothing about price. A customer could write their own for less. This is why
  `verifyPayment` requires the amount and order number from the merchant's records.

## From balances to a plan

1. **What can be spent.** Balances minus the XLM reserve, amounts tied up in offers, frozen
   trustlines and network fees. Unclaimed balances count only if their conditions hold for the whole
   signing window.
2. **What it is worth.** Order books and liquidity pools are read once into a local snapshot. Each hop
   uses the book or the pool, whichever is cheaper, as Stellar does.
3. **Which to use.** Every combination of up to eight assets is priced. Market depth used by one asset
   is not available to the next. Money already in the merchant's asset goes first, then the plan that
   loses least, with one conversion preferred over several.

An asset is only used while it converts within 3% of its fair price. Wallet totals often include value
that nobody would buy at that price, and that part is left out.

## Settling from balances

One classic transaction, signed once:

- `payment` for the merchant's own asset
- `pathPaymentStrictReceive` for each conversion, sent directly to the merchant
- `claimClaimableBalance` first, when unclaimed money is needed

Each conversion states the exact amount the merchant receives and the most it may cost, 1% above the
quote. The transaction is valid for 180 seconds. Stellar applies all of its operations or none, so no
contract is needed and there is no partial state to clean up.

## Settling with credit

Stellar does not allow a contract call next to other operations in one transaction. Paying part from a
balance and part from a loan therefore needs one contract that does both. `settle`:

1. checks the payer's authorization, the deadline and that this request was not settled before
2. sends the payer's share to the merchant
3. supplies collateral to Blend and borrows the rest straight to the merchant
4. compares balances, and reverts unless the merchant gained exactly the amount due and the payer lost
   exactly what they approved

The contract never holds funds and has no owner, no upgrade path and no settings.

The loan is planned to leave a health factor of 1.6, where Blend liquidates below 1. It is never
selected for the customer. They see the rate, the collateral, the total owed and the price drop that
would put them at risk, and tick a separate consent.

## Paying the network fee

The submit route wraps the signed payment in a fee bump. Before it does, it checks that the
transaction pays this merchant exactly this amount, for this request, from its signer, expires soon and
contains nothing else. It then reads the result back from the ledger before calling it paid.

The sponsor key can spend its own XLM on fees. It cannot change or redirect a payment.

## When something goes wrong

| What happens                      | Result                                                               |
| --------------------------------- | -------------------------------------------------------------------- |
| A price moves past its limit      | Whole transaction fails. New quote offered                           |
| Quote is too old                  | Refused by the server, and by Stellar                                |
| Someone already paid              | Refused, and the existing receipt is shown                           |
| Pool refuses the loan             | Found in simulation, before the customer signs                       |
| Connection drops after approval   | The page asks the ledger until the time limit makes the answer final |
| Merchant cannot receive the asset | Shown before a wallet is connected                                   |

The connection case relies on a property of Stellar: a transaction cannot be included after its time
limit. Reading the ledger after that moment is a certain answer, so nobody is asked to pay twice.

## Why a window and not a frame

Wallet extensions do not run reliably inside another site's frame, and customers should see whose page
they are approving on. The checkout refuses to be framed. Its message back to the shop is only a hint;
the shop's server confirms on the ledger.

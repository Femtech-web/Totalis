# How Totalis is built

![System design: the merchant's site, the Totalis checkout, Stellar and Base](media/system-design.png)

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

### Why no database

We looked at where one could help, and each case already had a better record:

| What must be remembered                | Where it is                                                          |
| -------------------------------------- | -------------------------------------------------------------------- |
| The terms of a request                 | In its link, sealed by its id                                        |
| Whether it was paid                    | On the ledger, readable without us                                   |
| What the sponsor has spent today       | In the sponsor's own history on the ledger                           |
| Whether payments are paused            | A note on the sponsor's account                                      |
| A payment on its way from Base         | In Base's log and at Circle. The customer's browser keeps its hash   |
| Links made on the Request payment page | In their browser only, as a convenience                              |
| Whether an order was shipped           | In the merchant's database, where it belongs. `fulfilOnce` claims it |

A database would add customer data to protect and a second answer to "was this paid?". It becomes worth
having for merchant accounts, webhooks or delivery that must continue for hours. None of these exist
today.

## From balances to a plan

1. **What can be spent.** Balances minus the XLM reserve, amounts tied up in offers, frozen
   trustlines and network fees. Unclaimed balances count only if their conditions hold for the whole
   signing window.
2. **What it is worth.** Order books and liquidity pools are read once into a local snapshot. Each hop
   uses the book or the pool, whichever is cheaper, as Stellar does.
3. **Which to use.** Every combination of up to eight assets is priced. Market depth used by one asset
   is not available to the next. Money already in the merchant's asset goes first, then the plan that
   loses least, with one conversion preferred over several. Investments go last, for only what the other
   balances cannot cover. The customer can untick any balance to change that.

Before any of this, the merchant's account is checked: that it exists, accepts the asset, is not frozen,
has room for the amount and does not need a memo. The Request payment page runs the same checks while the
link is being made.

An asset is only used while it converts within 3% of its fair price. Wallet totals often include value
that nobody would buy at that price, and that part is left out.

## Settling from balances

One classic transaction, signed once:

- `payment` for the merchant's own asset
- `pathPaymentStrictReceive` for each conversion, sent directly to the merchant
- `claimClaimableBalance` first, when unclaimed money is needed
- four operations that create the request's marker account, described below

Each conversion states the exact amount the merchant receives and the most it may cost, 1% above the
quote. The transaction is valid for 180 seconds. Stellar applies all of its operations or none, so no
contract is needed and there is no partial state to clean up.

Investments are left out of the plan until the customer agrees to sell them.

## Paid once

Classic Stellar has no "only if this was not paid before". It does refuse to create an account that
already exists. So every payment also creates an account whose key is derived from the request id. A
second payment of the same request fails at that step and takes its conversions with it.

Anyone can derive that key, so the account is locked as it is created: its own key is removed and the
sponsor becomes its only signer. The sponsor pays its 1.5 XLM reserve and gets it back after the request
expires, by closing the account with `pnpm ops:release`.

It is also an index. The payment's transaction is the marker's first, so a merchant with thousands of
later payments can still find it in one lookup.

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

## Settling on Base

`settle_remote` in the same contract takes the payer's USDC and burns it through Circle's CCTP, naming the
merchant's Base address, the exact amount and the request id. Circle signs for the burn and delivers it.

A contract call cannot sit beside conversions, so a customer without enough USDC makes two transactions:
convert into their own account, then send. The first one leaves them holding USDC, so stopping there
loses nothing, and the same link continues from that point.

The payment has its own stages, and only the last one means the merchant was paid:

```
departed      burned on Stellar
attested      signed by Circle, being delivered
undelivered   signed, but not delivered. Anyone can deliver it, only to the merchant
settled       minted to the merchant, read from Base itself
```

`verifyPayment` reports the first three as `in_transit`.

## Paying from Base

The reverse uses no contract of ours. The customer's own wallet burns USDC through Circle's contract on
Base, naming Circle's forwarder on Stellar as the receiver. What Circle signs also carries the
merchant's Stellar account and the request id.

The page gives `/api/deliver` the hash as soon as the wallet returns it. From then on the server works
alone for up to 40 seconds, several times what Circle usually needs, so the customer can close the page. It
waits for that signature, then sends one Stellar transaction to the forwarder. It mints
the USDC and passes it to the merchant in the same step. Anyone could send it, because the account to
pay is fixed inside the signed message.

The page may close before the server hears of the payment, so the server also looks for itself. Every payment
is in Base's public log, with the merchant's account and the request id inside. A sweep reads the last day of
that log, asks Circle for each signature and delivers what has not arrived. It runs after anyone checks a
request that could be paid from Base, at most once a minute on each server, and twice a day on a schedule. It
is safe to repeat, because Circle's contract accepts each message once. On mainnet it serves invited merchants
only, so strangers cannot spend the fee budget.

The receipt is rebuilt from that Stellar transaction: Circle's forwarder, a known chain, this merchant,
this request id, and at least the full amount. The customer adds Circle's fee on top, and any part of it
that Circle did not use goes to the merchant.

## Withdrawing to a bank

A withdrawal is separate from a payment and never touches the contract. The merchant signs in to a provider
with SEP-10 and gives it their details on its own page, through SEP-24. The provider's record is the state, so
signing in again on any device finds an unfinished withdrawal.

LINK, the naira provider, takes its own token rather than USDC. After LINK has accepted the withdrawal and named
the exact amount, Totalis plans the purchase in twenty pieces, each on whichever route is cheapest after the
ones before it. Pieces on the same route are merged, so the result is one transaction of a few
`pathPaymentStrictReceive` operations back to the merchant's own account, each with a limit. The purchase is
held to the same 3% as a payment. Sending the token to LINK is a second approval, with the memo LINK gave.

## Paying the network fee

The submit route wraps the signed payment in a fee bump. Before it does, it checks that the transaction
pays this merchant exactly this amount, for this request, from its signer, expires soon and contains
nothing else. It then reads the result back from the ledger before calling it paid.

The sponsor key can spend its own XLM on fees and marker reserves. It cannot change or redirect a
payment.

What it may spend is limited per day, per wallet and in total. Those limits are computed from the
sponsor's own history on the ledger, so they survive restarts and hold across servers without a
database. A note on the sponsor's account stops every server at once.

## Networks

Testnet and mainnet have separate asset lists, addresses, keys and limits. A request names its network
and the name is part of its id. An address on Base carries its chain's number, so a request cannot point at the
wrong Base network either. Mainnet refuses payments unless an operator turns it on, lists the accounts and
supplies a separate key. It then allows 8 USDC at most, from balances only. The contract is not deployed there.

Paying from Base on mainnet has a second switch and uses the same list, with the payer's `0x` address on it.
Switching it off stops new payments only. Delivery needs just the sponsor's key, so money that has already left
Base always finishes. `/api/service` says what is open and names any setting that is missing, never its value.

`pnpm mainnet:rehearse` runs the mainnet routes and limits with test money. It pays exactly 8 USDC, then
shows that a second payment, a larger one, an unlisted payer, an unlisted merchant and a merchant on another
chain are all refused, and that the stop switch works. It buys another currency over several routes in one
transaction. Then it pays from Base, switches everything off while the money is on its way, tells the server
nothing, and shows that the merchant is still paid.

## When something goes wrong

| What happens                      | Result                                                               |
| --------------------------------- | -------------------------------------------------------------------- |
| A price moves past its limit      | Whole transaction fails. New quote offered                           |
| Quote is too old                  | Refused by the server, and by Stellar                                |
| Someone already paid              | Refused, and the existing receipt is shown                           |
| Pool refuses the loan             | Found in simulation, before the customer signs                       |
| Connection drops after approval   | The page asks the ledger until the time limit makes the answer final |
| Merchant cannot receive the asset | Shown before a wallet is connected                                   |
| Circle is slow to deliver         | Shown as on its way, never as paid. Can be finished by hand          |
| Payments are paused               | The checkout says so before anyone signs                             |

The connection case relies on a property of Stellar: a transaction cannot be included after its time
limit. Reading the ledger after that moment is a certain answer, so nobody is asked to pay twice.

## Why a window and not a frame

Wallet extensions do not run reliably inside another site's frame, and customers should see whose page
they are approving on. The checkout refuses to be framed. Its message back to the shop is only a hint;
the shop's server confirms on the ledger.

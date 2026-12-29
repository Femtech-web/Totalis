# What Totalis does not do

**Mainnet payments are small and mostly closed.** Anyone can use mainnet for live prices and wallet checks.
Two routes can take real money, each with its own switch and at most 8 USDC a payment: from Stellar
balances, between invited accounts only, and from USDC on Base. We rehearsed both with the real server code
on test money. No real payment has gone through either yet. The settlement contract is not part of them and
has not been audited.

**Failed payments cost a fee.** No assets move, but Stellar still charges for a failed transaction. The
sponsor pays it.

**Completed payments are final.** Totalis cannot reverse or recover them. Refunds are between the
merchant and the customer.

## Paying twice

Each balance payment creates a marker account whose address comes from the request, so a second one
fails whole. Loans and payments to Base use the contract's own record. What remains:

- A loan and a balance payment for the same request, seconds apart, could both succeed. The two records
  are separate. Our server checks both first, which covers everything but that moment.
- Someone can always send a merchant money outside Totalis.
- Someone with the link could create the marker without paying. That blocks the link and costs nobody
  money. The merchant makes a new one.

`verifyPayment` reports extra payments so the merchant can return them. Shipping once is a different
problem that no ledger can solve. The SDK's `fulfilOnce` handles it with a store in the merchant's own
database. The example shop has no database and keeps that record in memory.

## Investments

Recognizing an asset is not a promise that it can be spent. That depends on its issuer's authorization
and on someone buying it at a fair price at that moment. The [assets page](https://totalis-checkout.vercel.app/assets)
asks the market each minute.

- We have run **one** payment funded by selling part of a tokenized investment. It used TESOURO from
  Etherfuse's own sandbox, bought on testnet's public market. Nobody sells enough of it there to offer
  it to visitors. The practice wallet uses TBILL instead, a stand-in we issue and quote at the mainnet
  price of Etherfuse's USTRY.
- We have not run a payment backed by a tokenized investment as **collateral**. The testnet pool does
  not accept any, and the mainnet pools that do were not lending on 29 December 2026.
- GILTS, EUROB and KTB had too few buyers. BENJI can only be redeemed through its issuer.
- Nobody can pay with real tokenized shares today. Three genuine funds exist on Stellar mainnet, issued by
  WisdomTree: SPXU, TECH and EQTY. WisdomTree approves each holder, and on 29 December 2026 nobody was
  offering to buy any of them on Stellar's market. We list them as redeemed through the issuer. If a buyer
  appears, the checkout can use them without a change, and still asks first.
- The practice wallet with shares uses SHARE, a stand-in we issue at an invented price. Its issuer approves
  each holder, as WisdomTree does. After we withdrew that approval, the wallet could no longer pay with it.
- Every single-company token we found, such as TSLA, NVDA or AAPL, had an issuer we could not verify. We do
  not list those.

## Credit

It covers a gap in the merchant's asset and cannot be mixed with converting other balances in the same
payment. Repaying happens in Blend, not here. It is available on testnet only. The mainnet Blend pools
we read on 29 December 2026 were paused or frozen.

Testnet collateral prices are not real. Blend's test oracle valued XLM at $0.42 when it traded near
$0.11. The checkout says so in the loan details.

## Payments to Base

- It is not one atomic step. A customer without enough USDC approves twice, and the merchant is paid
  when Base confirms, about 20 seconds later in our runs.
- It depends on Circle to sign and deliver. If delivery does not happen, anyone can finish it from the
  payment page with a wallet on Base. We made a delivery fail on purpose and finished
  it with that button, using a scripted wallet rather than a wallet extension.
- Money that has left Stellar cannot be called back.

## Payments from Base

- Only USDC on Base, and only to a merchant paid in Circle's USDC on Stellar.
- Base cannot refuse a second payment of the same request. The checkout looks on Stellar for one first, so
  it cannot see one that is still on its way. `verifyPayment` reports extras.
- Our server sends the last transaction. It keeps going if the customer closes the page: we closed it
  within two seconds, twice, and the merchant was paid 12 and 15 seconds after the money left Base. If the
  page closes before our server hears about the payment, or Circle takes longer than about 40 seconds, it
  waits until the same link is opened again. After about a day Circle has to sign again, which we do not
  automate.
- The customer needs a little ETH on Base for gas.
- On mainnet this carries real risk. The USDC cannot be called back once it leaves Base, and the merchant is
  paid only after Circle signs and our server delivers. Our contract is not involved. The page checks the
  merchant's account and our limits again right before the customer approves.
- The 8 USDC limit is enforced by our page, because the customer's own wallet makes the payment on Base. If
  someone goes around it, we still deliver the money rather than leave it stuck.
- Our server can spend 2 XLM a day on mainnet fees, and a delivery costs about 0.025. New payments from Base
  stop at half of that, so the rest is kept for money already on its way.

## Local currency

- The working cash out uses the Stellar Development Foundation's test provider. It reports a completed
  payout and pays no bank.
- The same steps are built for LINK, which pays Nigerian banks, and it accepts our sign-in. They are
  closed. Its smallest payout is 10,000 naira. On 29 December 2026 that cost about 7.1 USDC, which fits our 8
  USDC limit, but the thin market would have lost 5% to 6% of it, and we refuse more than 3%. The cash-out
  page checks both live and opens to pilot accounts only when both fit.
- We have not run a payout with LINK. It would also need LINK's identity check and real money.
- A provider's status is its own word. The ledger proves the provider was sent USDC, not that a bank
  was paid.

## Everything else

**Some test assets are stand-ins.** Nobody was selling Circle's test EURC, so we issue a test euro, and a
test Treasury token for the same reason. We refresh their prices from mainnet and buy and sell them
ourselves. Credit uses the test dollar that Blend's pool lends. All are labelled. USDC is Circle's.

**Shared deposit addresses cannot receive.** Exchange addresses that need a memo are refused, because the
memo carries the request id.

**A closed window is not a cancelled order.** A customer may close the checkout right after approving.
Check the order again before its request expires.

**Spending limits are checked, not locked.** They are read from the ledger before each payment. Two
servers accepting payments in the same second can pass a limit by those few payments. Request rate
limits are per server and only slow abuse.

**Not built:** paying from chains other than Base, recurring payments, refunds from the interface.

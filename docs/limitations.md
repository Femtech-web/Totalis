# What Totalis does not do

**Payments are testnet only.** Mainnet is used for live quotes, wallet checks and the study. A small
invited pilot is built and switched off. No payment has been run through it, and the settlement contract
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
- We do not list tokenized shares. Every such asset we found had an issuer we could not verify.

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
  payment page with a wallet on Base. We tested the call's contents, not that button with a real wallet.
- Money that has left Stellar cannot be called back.

## Payments from Base

- **Not yet run end to end.** Circle's live contract on Base Sepolia accepts our transaction in simulation,
  and our receipts are tested against a message Circle really signed. A full payment still has to be made.
- Only USDC on Base, and only to a merchant paid in Circle's USDC on Stellar.
- Base cannot refuse a second payment of the same request. The checkout looks for one first, and
  `verifyPayment` reports extras.
- Our server sends the last transaction. If the customer closes the page before Circle signs, it waits
  until they open the link again. After about a day Circle has to sign again, which we do not automate.
- The customer needs a little ETH on Base for gas.

## Local currency

- The working cash out uses the Stellar Development Foundation's test provider. It reports a completed
  payout and pays no bank.
- The same steps are built for LINK, which pays Nigerian banks, and it accepts our sign-in. They open only
  to accounts in the mainnet pilot. We have not run a payout: it needs LINK's identity check and real money.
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

# What Totalis does not do

**Mainnet payments are for invited accounts.** Anyone can use mainnet for live prices and wallet checks.
Payments are limited to listed accounts and 8 USDC each, from Stellar balances or from USDC on Base. Each
has carried one real payment of 1 USDC, between accounts of ours: [from XLM](https://stellar.expert/explorer/public/tx/63d7a08bf7007cb62487ecd73a3468ee7b392124c95d0d522fc908be1a2504ad), and from Base, where it [left](https://basescan.org/tx/0x63903747ff143f212a89c0347e035da82772efbf254e6bd3e3274f6af6f7c878) and [arrived](https://stellar.expert/explorer/public/tx/ed07dbfae1130ead37f094a27165bb4819a05f580042e1c62c6310d26eded635) 7 seconds later.
That shows both routes work, not how reliable they are at volume. The settlement contract is not part of either
and has not been independently audited.

**The Varial wallet warned about our site.** During the payment from XLM, when the checkout was at
totalis-checkout.vercel.app, it showed "This site was flagged as malicious", both when connecting and when
approving. The amounts it showed were right. We believe the
flag is a mistake and are asking for a review. Until it is lifted, people who pay with Varial will see it.

**Gasless covers the fee of paying on Stellar.** The account must already exist and keep the minimum balance
Stellar asks for, which stays the customer's. Sending from Base needs a little ETH there. Accepting a new asset
and withdrawing to a bank use the account's own XLM. We cover up to 100 XLM of fees a day on testnet and 2 on
mainnet.

**Failed payments cost a fee.** No assets move, but Stellar still charges for a failed transaction. The
sponsor pays it.

**Completed payments are final.** Totalis cannot reverse or recover them. Refunds are between the
merchant and the customer.

## Paying twice

Each balance payment creates a marker account whose address comes from the request, so a second one
fails whole. Loans and payments to Base use the contract's own record. What remains:

- Base does not know which requests are paid. Two payments of the same request sent from Base within the same
  minute can both arrive.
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
and on someone buying it at a fair price at that moment. The [assets page](https://totalis.femdev.site/assets)
asks the market each minute.

- We have run **one** payment funded by selling part of a tokenized investment. It used TESOURO from
  Etherfuse's own sandbox, bought on testnet's public market. Nobody sells enough of it there to offer
  it to visitors. The practice wallet uses TBILL instead, a practice token we issue and quote at the
  mainnet price of Etherfuse's USTRY.
- We have not run a payment backed by a tokenized investment as **collateral**. The testnet pool does
  not accept any, and the mainnet pools that do were not lending on 29 December 2026.
- GILTS, EUROB and KTB had too few buyers. BENJI can only be redeemed through its issuer.
- Nobody can pay with real tokenized shares today. Three genuine funds exist on Stellar mainnet, issued by
  WisdomTree: SPXU, TECH and EQTY. WisdomTree approves each holder, and on 29 December 2026 nobody was
  offering to buy any of them on Stellar's market. We list them as redeemed through the issuer. If a buyer
  appears, the checkout can use them without a change, and still asks first.
- The practice wallet with shares uses SHARE, a practice token we issue at a price of our own. Its issuer approves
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
  server never hears about a payment, it finds it in Base's public log, when anyone next opens a payment page
  or at the latest in one of two scheduled runs a day. In the rehearsal nobody tells the server, and the
  payment still arrives. It looks back one day. After that Circle has to sign again, which we do not automate.
- That search depends on a public Base server that answers log queries. If it is down, payments still finish
  while the page is open or when the link is opened again.
- The customer needs a little ETH on Base for gas.
- On mainnet this carries real risk. The USDC cannot be called back once it leaves Base, and the merchant is
  paid only after Circle signs and our server delivers. Our contract is not involved. The page checks the
  merchant's account and our limits again right before the customer approves.
- The 8 USDC limit and the list of invited accounts are enforced by our page, because the customer's own
  wallet makes the payment on Base. If someone goes around them, we still deliver the money when the link is
  opened, rather than leave it stuck.
- Our server can spend 2 XLM a day on mainnet fees, and a delivery costs about 0.025. New payments from Base
  stop at half of that, so the rest is kept for money already on its way.

## Local currency

- On testnet the cash out uses the Stellar Development Foundation's test provider. It reports a completed
  payout and pays no bank.
- Naira goes through LINK, which pays Nigerian banks and works only with real money. LINK takes its own token,
  NGNC, from 10,000 at a time, so Totalis first buys it with the merchant's USDC. Few people sell it. On 29
  December 2026 the best single route lost 5% to 6%. Spread over four pools the loss was between 2.9% and
  3.3%, for about 6.90 USDC. We refuse more than 3%, so the route opens and closes with the market.
- We have run every step on testnet, against the Stellar Development Foundation's test provider and its own test
  token: sign in, give details, buy the token with USDC, send it and read back a finished payout. We have also run
  the split purchase there. We have not run a withdrawal with LINK: it needs LINK's identity check and real
  money. LINK accepts our sign-in.
- LINK lists no fee for 10,000 NGNC. The rate and time to the bank are LINK's.
- Providers that pay Nigerian banks from USDC directly exist, such as Paycrest from Base. Using one needs a
  verified business account with them, so it is not built.
- A provider's status is its own word. The ledger proves the provider was sent USDC, not that a bank
  was paid.

## Everything else

**Some test assets are ours.** Nobody was selling Circle's test EURC, so we issue a test euro, and a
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

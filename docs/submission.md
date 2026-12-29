# Submission

## Name

Totalis

## One line

Totalis is universal asset-funded checkout infrastructure for Stellar. Customers pay using eligible assets
they already hold, while merchants receive exactly what they request.

## Description

Many people on Stellar can afford a purchase but do not hold the currency the merchant wants. They have
to stop, exchange something, and come back.

Totalis does it on the payment page. It reads the customer's balances, works out what each is really worth
right now, and delivers the exact amount to the merchant in one Stellar transaction. If any part fails,
nothing moves.

The merchant receives the asset they asked for even when the customer:

- holds a different currency
- holds several assets, none of them enough
- holds an eligible investment, and agrees to sell part of it
- wants to keep an asset, and explicitly accepts a loan against it
- holds USDC on another blockchain, Base

All five use the same payment link, the same checkout and the same receipt. Merchants get them from one npm
package: create a payment, open the checkout, and confirm the result by reading the ledger. There is no
account to open with us and we never hold money.

## Why it matters

We sampled 3,032 recently active mainnet accounts. 719 could pay a 10 USDC invoice in USDC, and 1,010
could with Totalis. For a 10 EURC invoice it was 31 and 999. This measures ability to pay, not demand,
and most of the gain comes from paying with one other balance. The study and its limits are in the
repository.

More currencies, treasuries and funds keep arriving on Stellar. With Totalis a shop keeps one price in one
currency, and each new asset with a known issuer and real buyers can become a way to pay it.

## How it uses Stellar

- Several `pathPaymentStrictReceive` operations in one transaction, each paying the merchant directly
- Order books and liquidity pools, priced locally so shared depth is never counted twice
- An account created once per request, so the ledger itself refuses a second payment
- Fee bumps and sponsored reserves, so a customer with no spendable XLM can still pay
- Claimable balances, claimed and spent in the same transaction
- A Soroban contract that joins the customer's balance and a Blend loan in one atomic call, and sends USDC
  to Base through Circle's CCTP
- Circle's forwarder on Stellar, to pay a merchant from USDC that started on Base
- SEP-10 and SEP-24, to cash out through an anchor
- Tokenized treasuries and share funds, matched by issuer and sold only with consent. Shares are a stand-in
  on testnet, because the genuine funds have no buyers on Stellar yet

## What to try

No wallet is needed for these.

1. Open the home page and choose "Money split across currencies". Pay. About ten seconds.
2. Choose "Money in an investment" or "Shares in a fund". Nothing is sold until you agree.
3. Choose "XLM you would rather keep" and compare paying with borrowing.
4. Choose "A shop that wants its money on Base" and watch it arrive. About twenty seconds.
5. Buy a print from Halden Print Room, a separate shop with its own server that uses only our npm package.
6. Open Purchasing power and try an example wallet, to see what can be spent and what cannot.
7. Switch to Mainnet at the top and open Assets, to see which real investments could pay right now.

## Status

Open to anyone on testnet, with seventeen scenarios recorded and checked independently. Mainnet prices and
wallet checks are live. Mainnet payments are at most 8 USDC, behind two switches: from Stellar balances
between invited accounts, and from USDC on Base. Both have been rehearsed with test money, and no real
payment has gone through either yet. The cash out is a provider's sandbox and pays no
bank. The contract is not audited. Limits are listed in `docs/limitations.md`.

## Links

- Checkout: https://totalis-checkout.vercel.app
- Halden Print Room, the example shop: https://totalis-storefront.vercel.app
- Documentation: https://totalis-checkout.vercel.app/docs
- Repository: https://github.com/Femtech-web/Totalis
- Package: https://www.npmjs.com/package/@usetotalis/checkout
- Video:

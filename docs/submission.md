# Submission

## Name

Totalis

## One line

Totalis is universal asset-funded checkout infrastructure for Stellar. Customers pay with eligible assets
they already hold, while merchants receive exactly what they request.

## Description

Many people on Stellar can afford a purchase but do not hold the currency the merchant wants. They have
to stop, exchange something, and come back.

Totalis does it on the payment page. It reads the customer's balances, works out what each is really worth
right now, and delivers the exact amount to the merchant in one Stellar transaction. If any part fails,
nothing moves. Payments to or from Base cross in steps instead, and count as paid only when they arrive.

Paying on Stellar is gasless: Totalis covers the network fee, so customers need no spare XLM. From Base, they pay
Base's own small fee in ETH, and Totalis covers the Stellar side.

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
- SEP-10 and SEP-24, to withdraw to a bank through an anchor, and a purchase split over several pools to buy the
  naira token one of them redeems
- Tokenized treasuries and share funds, matched by issuer and sold only with consent. Shares are a practice
  fund on testnet, because the genuine ones have no buyers on Stellar yet

## The film

[Totalis in 2 minutes 40](https://youtu.be/wwSxULQCQcM). [What each part shows](demo.md), with the mainnet
transactions.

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
wallet checks are live. Mainnet payments, from Stellar balances or from USDC on Base, are limited to invited
accounts and 8 USDC each. Each has carried a real payment of 1 USDC, on 29 December 2026: [from XLM](https://stellar.expert/explorer/public/tx/63d7a08bf7007cb62487ecd73a3468ee7b392124c95d0d522fc908be1a2504ad), and from Base, where it [left](https://basescan.org/tx/0x63903747ff143f212a89c0347e035da82772efbf254e6bd3e3274f6af6f7c878) and [arrived](https://stellar.expert/explorer/public/tx/ed07dbfae1130ead37f094a27165bb4819a05f580042e1c62c6310d26eded635) 7 seconds later.

Naira withdrawals through LINK follow the same rules, and open only while the market cost is under 3%. None
has been made yet. On testnet the cash out uses a provider's sandbox and pays no bank. The contract has not
been independently audited. [Limits](limitations.md) lists everything Totalis does not do.

## Links

- Checkout: https://totalis.femdev.site
- Halden Print Room, the example shop: https://halden.femdev.site
- Documentation: https://totalis.femdev.site/docs
- Repository: https://github.com/Femtech-web/Totalis
- Package: https://www.npmjs.com/package/@usetotalis/checkout
- Film: https://youtu.be/wwSxULQCQcM

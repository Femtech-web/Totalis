# Submission

## Name

Totalis

## One line

Pay with the value you already own: one exact Stellar payment from whatever balances a customer holds.

## Description

Many people on Stellar can afford a purchase but do not hold the currency the merchant wants. They
have to stop, exchange something, and come back.

Totalis is a checkout that does it in one approval. It reads the customer's balances, works out what
each is really worth right now, and builds a single Stellar transaction that delivers the exact amount
to the merchant. If any part fails, nothing moves. Customers who would rather keep an asset can choose
to borrow the gap from Blend instead, with every term shown first.

Merchants install one package. They create a payment, open the checkout and confirm the result by
reading Stellar. There is no account to open with us and we never hold money.

## Why it matters

We sampled 3,032 recently active mainnet accounts. 719 could pay a 10 USDC invoice in USDC, and 1,010
could with Totalis. For a 10 EURC invoice it was 31 and 999. This measures ability to pay, not demand,
and most of the gain comes from paying with one other balance. The study and its limits are in the
repository.

## How it uses Stellar

- Several `pathPaymentStrictReceive` operations in one transaction, each paying the merchant directly
- Order books and liquidity pools, priced locally so shared depth is never counted twice
- Fee bumps, so a customer with no spendable XLM can still pay
- Claimable balances, claimed and spent in the same transaction
- A Soroban contract that joins the customer's balance and a Blend loan in one atomic call
- Memo hashes that tie each payment to the exact request it settles

## What to try

1. Open the home page and choose "Money split across currencies". Pay. About ten seconds.
2. Choose "XLM you would rather keep" and compare paying with borrowing.
3. Buy a print from the separate shop.
4. Open the receipt's transaction and see each balance pay the merchant.

## Status

Working on testnet. The contract is not audited. Limits are listed in `docs/limitations.md`.

## Links to fill in

- Checkout:
- Shop:
- Repository:
- Video:

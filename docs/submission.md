# Submission

## Name

Totalis

## One line

Pay with the value you already own: checkout for Stellar that turns whatever a customer holds into the
exact amount a merchant asked for.

## Description

Many people on Stellar can afford a purchase but do not hold the currency the merchant wants. They have
to stop, exchange something, and come back.

Totalis is a checkout that does it in one approval. It reads the customer's balances, works out what
each is really worth right now, and builds a single Stellar transaction that delivers the exact amount to
the merchant. If any part fails, nothing moves. Customers can agree to sell part of a tokenized
investment, or keep an asset and borrow the gap from Blend, with every term shown first. Merchants can be
paid on Stellar, or in USDC on Base, and a customer whose USDC is on Base can pay a merchant on Stellar.

Merchants install one package. They create a payment, open the checkout and confirm the result by reading
the ledger. There is no account to open with us and we never hold money.

## Why it matters

We sampled 3,032 recently active mainnet accounts. 719 could pay a 10 USDC invoice in USDC, and 1,010
could with Totalis. For a 10 EURC invoice it was 31 and 999. This measures ability to pay, not demand,
and most of the gain comes from paying with one other balance. The study and its limits are in the
repository.

## How it uses Stellar

- Several `pathPaymentStrictReceive` operations in one transaction, each paying the merchant directly
- Order books and liquidity pools, priced locally so shared depth is never counted twice
- An account created once per request, so the ledger itself refuses a second payment
- Fee bumps and sponsored reserves, so a customer with no spendable XLM can still pay
- Claimable balances, claimed and spent in the same transaction
- A Soroban contract that joins the customer's balance and a Blend loan in one atomic call, and sends USDC
  to Base through Circle's CCTP
- SEP-10 and SEP-24, to cash out through an anchor
- Tokenized treasuries, matched by issuer and sold only with consent

## What to try

1. Open the home page and choose "Money split across currencies". Pay. About ten seconds.
2. Choose "XLM you would rather keep" and compare paying with borrowing.
3. Choose "A shop that wants its money on Base" and watch it arrive. About twenty seconds.
4. Choose "Money in an investment". Nothing is sold until you agree.
5. Buy a print from the separate shop.
6. Switch to Mainnet at the top and open Assets, to see which real investments could pay right now.

## Status

Working on testnet, with fourteen scenarios recorded and checked independently. Mainnet is read only. The
cash out is a provider's sandbox and pays no bank. The contract is not audited. Limits are listed in
`docs/limitations.md`.

## Links

- Checkout: https://totalis-checkout.vercel.app
- Shop: https://totalis-storefront.vercel.app
- Documentation: https://totalis-checkout.vercel.app/docs
- Repository: https://github.com/Femtech-web/Totalis
- Package: https://www.npmjs.com/package/@usetotalis/checkout
- Video:

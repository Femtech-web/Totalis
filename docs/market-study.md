# Could more people pay?

A read-only study of Stellar mainnet, taken on 28 December 2026. It asks one question: for a given
invoice, how many recently active accounts could pay it from the merchant's asset, from any one
balance, and only by combining balances?

"Could pay" means our own planner found a payment that would execute against live order books and
pools, after reserves, open offers, frozen trustlines, fees, a 1% price limit and a 3% cap on
conversion loss.

## Results

3,032 accounts, seed 20261228, ledgers 65,721,805 to 66,240,205, prices at 21:29 UTC.

| Invoice  | Merchant's asset alone | Any one balance | Only by combining | Total with Totalis |
| -------- | ---------------------- | --------------- | ----------------- | ------------------ |
| 5 USDC   | 769                    | 1,096           | 1                 | 1,097              |
| 10 USDC  | 719                    | 1,006           | 4                 | 1,010              |
| 25 USDC  | 636                    | 875             | 11                | 886                |
| 50 USDC  | 570                    | 769             | 8                 | 777                |
| 100 USDC | 500                    | 668             | 8                 | 676                |
| 250 USDC | 383                    | 510             | 3                 | 513                |
| 10 EURC  | 31                     | 994             | 5                 | 999                |
| 50 EURC  | 27                     | 755             | 9                 | 764                |

A second sample (2,892 accounts, seed 7) gave 718, 996, 3 and 999 for 10 USDC, and 29, 981, 6 and 987
for 10 EURC.

### What this says

- **Accepting any balance matters.** 34% to 43% more accounts could pay a USDC invoice, depending on
  its size. For a EURC invoice, 31 accounts became 999.
- **Combining several balances rarely decides it.** It was essential for 0.03% to 0.36% of accounts.
  We expected more. 205 accounts (7%) held two or more balances worth at least a dollar, but usually
  one of them was enough.
- **Two thirds could not pay 10 USDC at all.** Many active accounts hold very little. No checkout
  changes that.

This changed how we describe the product. "Pay with whatever you hold" is the main value. Combining is
what makes it still work when no single balance is enough.

### What it does not say

Balances show capacity. They do not show that anyone abandoned a checkout, wanted to buy something or
would choose to pay this way.

## People already do this by hand

We read up to 200 recent operations for 700 of the same accounts, over 90 days, and left out five that
looked automated. 55 of the remaining 695 converted one asset into another inside their own account.
28 of them then paid somebody with what they bought within 15 minutes, typically 30 seconds later.

That is 4% of accounts, but half of those who convert. It counts path payments to oneself only, so
trades through order-book offers or contracts are missed. Some quick sequences may be software we did
not recognize.

## Borrowing instead of selling

Read the same evening:

| Asset   | Holders | Share supplied to Blend |
| ------- | ------- | ----------------------- |
| USTRY   | 1,216   | 0.01%                   |
| CETES   | 1,435   | 0.85%                   |
| TESOURO | 223     | 0.33%                   |
| USDY    | 3,486   | none                    |
| BENJI   | 1,418   | none                    |

All three Blend pools we read had borrowing paused or frozen, and still did on 29 December. People do hold tokenized treasuries on
Stellar, and almost none of them can be borrowed against there today. We therefore show credit on
testnet only. 18 accounts in the main sample held one of these assets.

## Method

1. Pick 900 ledgers at random from the last 30 days with a seeded generator.
2. Keep every account that paid someone else in them. Remove 11,551 addresses that
   [stellar.expert's directory](https://stellar.expert/directory) lists as exchanges, issuers, anchors
   or other services. That removed 3% of senders.
3. Read each account's current balances over RPC. Remove accounts that require a memo, since those are
   shared deposit accounts.
4. Run the same planner the checkout uses, for each amount.

Ten assets are considered: XLM, USDC, EURC, PYUSD, USTRY, CETES, TESOURO, USDY, BENJI and AQUA, each
matched by issuer.

Known limits:

- Busy accounts are likelier to be sampled, and some are software. The directory does not know them all.
- Other assets are ignored, so real capacity is somewhat higher.
- An account is not a person. Some people use several.
- About 17% of sampled accounts no longer existed when balances were read, and were dropped.
- It is one evening's prices.

We planned to cross-check the sample against Hubble, Stellar's public BigQuery dataset, and have not
done so yet.

```bash
pnpm analysis 20261228 66240205            # same sample; balances and prices will have moved
pnpm analysis 7
pnpm exec tsx analysis/conversions.ts
pnpm analysis:credit
```

Raw results are in [analysis/results](../analysis/results).

## Others working on this

**[Mesh](https://meshpay.com/blog/smartfunding-how-it-works)** is the closest idea. Its SmartFunding
draws on up to five balances inside a connected account and settles one amount to the merchant. It is a
hosted network that links exchange accounts and wallets across chains. Totalis covers far less ground:
only Stellar, only self-custody wallets. In return the whole payment is one ledger transaction, there
is no account to link, and the merchant can verify it without trusting us.

**[Path payments](https://developers.stellar.org/docs/build/guides/transactions/path-payments)** are
part of Stellar and any wallet can use them. Each one converts a single asset. Totalis uses several in
one transaction, decides which, and ties them to a request.

**[Switch](https://github.com/ukcreations/Switch)**, another Stellar project, spends USDC and borrows the shortfall from Blend in one
transaction. Our credit option works in a similar way. Totalis differs in starting from what the
customer owns, across currencies, and treating a loan as something they may choose.

We did not find another Stellar checkout that combines several balances into one exact payment. That is
the result of a search, not proof that none exists.

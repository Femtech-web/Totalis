Totalis is universal asset-funded checkout infrastructure for Stellar. Customers pay with eligible assets they already hold, while merchants receive exactly what they request.

That holds when the customer has a different currency, several small balances, an investment, something they would rather borrow against than sell, or USDC on Base. You add one package, and it works the same way for all of them.

It is not a wallet or an exchange. Nobody deposits anything with us, and we never hold the money in between.

## How a payment works

1. **Your server creates a payment.** The amount, your account and your order number go into a link. There is nothing to register with us first.
2. **The customer opens the checkout** and connects their wallet. Totalis reads what they hold, prices it and suggests the cheapest mix that reaches the exact amount.
3. **They approve it.** From Stellar, everything happens in one transaction: all of it, or none of it. To or from Base, the money [crosses in steps](/docs/cross-chain) and counts as paid when it arrives.
4. **Your server asks the ledger** whether the order was paid, then ships it once.

## What works today

| Capability                                              | Testnet                    | Mainnet                                            |
| ------------------------------------------------------- | -------------------------- | -------------------------------------------------- |
| Pay from one or several balances                        | Open                       | [Invited accounts](/docs/configuration#mainnet)    |
| Pay with money sent to the customer but not yet claimed | Open                       | Invited accounts                                   |
| Pay without spare XLM                                   | Open                       | Invited accounts                                   |
| [Sell part of an investment](/docs/assets#investments)  | Open, with practice assets | Invited accounts, for assets that have buyers      |
| [Pay from USDC on Base](/docs/cross-chain)              | Open                       | Invited accounts                                   |
| [Borrow the missing part](/docs/credit)                 | Open                       | Not available                                      |
| [Receive USDC on Base](/docs/cross-chain)               | Open                       | Not available until the contract is audited        |
| [Cash out to a bank](/docs/cash-out)                    | Provider's sandbox         | Naira, for invited accounts when the price is fair |

Mainnet payments are limited to 8 USDC each while the service is opened gradually. The [status API](/docs/http-api#see-whether-payments-are-open) says whether they are open at this moment.

> The settlement contract, used for credit and payments to Base, has not been independently audited. It runs on testnet only.

## Where to begin

- [Quickstart](/docs/quickstart): take a test payment on your own site.
- [Verify and fulfil](/docs/verify): the one step you must not skip.
- [Security and limits](/docs/security): read this before you rely on it.

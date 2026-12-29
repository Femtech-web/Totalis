Totalis is universal asset-funded checkout infrastructure for Stellar. Customers pay using eligible assets they already hold, while merchants receive exactly what they request.

That holds when the customer has a different currency, several small balances, an investment, something they would rather borrow against than sell, or USDC on Base. You add one package, and it works the same way for all of them.

It is not a wallet or an exchange. Nobody deposits anything with us, and we never hold the money in between.

## How a payment works

1. **Your server creates a payment.** The amount, your account and your order number go into a link. There is nothing to register with us first.
2. **The customer opens the checkout** and connects their wallet. Totalis reads what they hold, prices it and suggests the cheapest mix that reaches the exact amount.
3. **They approve it.** Everything happens in one Stellar transaction: all of it, or none of it.
4. **Your server asks the ledger** whether the order was paid, then ships it once.

## What works today

| Capability                                              | Where                        | Notes                                                                                 |
| ------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------- |
| Pay from one or several balances                        | Testnet                      | One approval                                                                          |
| Pay with money sent to the customer but not yet claimed | Testnet                      | One approval                                                                          |
| Pay without spare XLM                                   | Testnet                      | The checkout pays the network fee                                                     |
| Borrow the missing part                                 | Testnet                      | Through Blend. [Not available on mainnet](/docs/credit)                               |
| Receive USDC on Base                                    | Testnet                      | Through Circle. [One or two approvals](/docs/cross-chain)                             |
| Pay from USDC on Base                                   | Testnet                      | [With MetaMask or another wallet](/docs/cross-chain)                                  |
| Cash out to a bank                                      | Provider sandbox             | [No bank is paid](/docs/cash-out)                                                     |
| Spend tokenized investments                             | Testnet, live mainnet quotes | [Only with consent. Depends on the asset](/docs/assets)                               |
| Mainnet payments                                        | Small and limited            | [Up to 8 USDC. From Stellar by invitation, or from Base](/docs/configuration#mainnet) |

> The settlement contract has not been audited. Use test money.

## Where to begin

- [Quickstart](/docs/quickstart): take a test payment on your own site.
- [Verify and fulfil](/docs/verify): the one step you must not skip.
- [Security and limits](/docs/security): read this before you rely on it.

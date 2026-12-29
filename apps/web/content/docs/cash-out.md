A cash out moves money you have already received from Stellar to a bank account. A payout provider does it: a company that checks who you are, takes your tokens and pays your bank. Totalis connects your account to that provider and follows the payout. It never holds the money.

## How it works

[Cash out](/app/cash-out) uses Stellar's open standard for withdrawals (SEP-24):

1. You sign in to the provider with your wallet. There is no password, and no money moves.
2. The provider opens its own page for your identity and bank details. We never see them.
3. You approve the transfer from your wallet, after the provider has accepted it.
4. We show the status the provider reports, its fee and the amount paid out.

## Availability

| Route                   | Provider                                       | Status                                                     |
| ----------------------- | ---------------------------------------------- | ---------------------------------------------------------- |
| Nigerian naira          | LINK, on mainnet                               | Invited accounts, when every check below passes            |
| US and Canadian dollars | Stellar Development Foundation's test provider | Testnet. It reports a finished payout, but no bank is paid |

## Nigerian naira

LINK redeems NGNC, its naira token on Stellar, and pays Nigerian bank accounts. You can start with USDC. Once LINK has accepted your details, Totalis buys the exact amount of NGNC with your USDC, into your own account, and then you approve sending it to LINK.

A withdrawal goes ahead only when all of these hold. The [cash-out page](/app/cash-out) checks them live and says which one is in the way:

- **Mainnet payments are open** and your account is [invited](/docs/configuration#mainnet).
- **LINK is paying out.** It sets its own limits, from 10,000 to 5,000,000 NGN on 29 December 2026.
- **It fits the limit.** Mainnet payments and withdrawals are capped at 8 USDC for now.
- **The price is fair.** Few people sell NGNC, so a large purchase moves its price. Totalis spreads it over several pools and stops if more than 3% would be lost. An account that already holds NGNC skips this step.

On 29 December 2026, 10,000 NGN cost about 6.90 USDC, with a market cost of about 3%. That is close to the limit, so availability can change during a day.

LINK checks your identity itself, and works only with real money.

## Whose word to trust

The ledger can prove that you sent the money to the provider. Whether the bank was paid is the provider's word, and only your bank can confirm it. If the provider stops a payout, only the provider can return the money.

## Keep orders and payouts apart

A paid order and a completed payout are separate events. Ship when the order is `paid`. Do not wait for the bank.

Totalis never converts to local currency itself. That needs a licensed provider, which will check who you are and which bank account is yours. What we do is connect your account to that provider and follow the payout.

## What works

[Cash out](/app/cash-out) connects to a provider through Stellar's standard for withdrawals (SEP-24):

1. You sign in to the provider with your wallet. No password, and no money moves.
2. The provider opens its own page for your bank details. We never see them.
3. You approve the transfer.
4. We show the status the provider reports, along with its fee and the amount paid out.

> **This is a sandbox.** It uses the Stellar Development Foundation's test provider. It reports a completed payout, but no bank is paid.

A provider's status is the provider's word. The ledger can prove you sent it USDC. Only your bank can prove the money arrived.

## Nigerian naira

LINK redeems NGNC, a naira token on Stellar mainnet, to Nigerian bank accounts. We read its published limits and the market price live, and show them on the [cash-out page](/app/cash-out).

The same steps are built for LINK, and it accepts our sign-in. They open only for accounts in the [mainnet pilot](/docs/configuration#the-mainnet-pilot), which is off. We have not run a payout: LINK has no sandbox, so one needs its identity check and real money.

On 29 December 2026 the smallest payout LINK accepts, 10,000 naira, would have cost about 5% more than the best price on Stellar. Totalis refuses routes that lose more than 3%, so it would not have offered it.

## Keep the two apart

A paid order and a completed payout are separate events. Ship when the order is `paid`. Do not wait for the bank.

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

The same steps are built for LINK, and it accepts our sign-in. They are closed today for two reasons, which the page checks live:

- **The minimum is too high.** LINK pays out 10,000 naira or more. On 29 December 2026 that cost about 7.11 USDC, and the [mainnet pilot](/docs/configuration#the-mainnet-pilot) stops at 5.
- **The price is too poor.** Few people sell NGNC, so buying that much lost 5.9% against the best price. Totalis refuses more than 3%.

We will not raise either limit to make a payout go through. We have not run one: LINK has no sandbox, so it also needs LINK's identity check and real money.

## Keep the two apart

A paid order and a completed payout are separate events. Ship when the order is `paid`. Do not wait for the bank.

## Payment statuses

| Status       | Meaning                                                               |
| ------------ | --------------------------------------------------------------------- |
| `open`       | Not paid. It still can be                                             |
| `in_transit` | USDC has left the customer on Stellar and has not reached you on Base |
| `paid`       | You have the full amount                                              |
| `expired`    | Not paid, and it no longer can be                                     |

There is no "partly paid". A payment on Stellar settles completely or changes nothing.

Failed attempts are not a status. The order stays `open`, and the customer can try again.

## Stages of a payment to Base

`delivery.stage` says how far an `in_transit` payment has got.

| Stage         | Meaning                                                                                                                       |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `departed`    | Confirmed on Stellar. Circle has not signed for it yet                                                                        |
| `attested`    | Circle has signed and is delivering it                                                                                        |
| `undelivered` | Circle signed but nobody delivered it. The money is safe, and [anyone can finish it](/docs/cross-chain#if-it-does-not-arrive) |
| `settled`     | You have it on Base. The status is now `paid`                                                                                 |

## Error codes

A `TotalisError` has a `code` for your program and a `message` you can show to people.

| Code                      | What happened                                                     | What to do                                                     |
| ------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------- |
| `invalid_amount`          | Not a positive decimal, or too many decimals                      | Send a string such as `"24.50"`                                |
| `invalid_asset`           | Not `CODE:ISSUER` or `native`                                     | Check the issuer                                               |
| `invalid_request`         | A term is missing or wrong, or the token is not this order        | Fix the request. Never ship                                    |
| `request_expired`         | Too late to pay                                                   | Create a new payment                                           |
| `already_paid`            | This request was paid before                                      | Show the receipt                                               |
| `account_not_found`       | The wallet has never been funded on this network                  | Check the network                                              |
| `merchant_cannot_receive` | Your account does not accept the asset, or needs a memo           | Add the asset, or use your own account                         |
| `insufficient_value`      | Nothing the customer holds can reach the amount                   | They need more funds                                           |
| `credit_unavailable`      | The lending pool is closed, or the collateral is too small        | Pay another way                                                |
| `quote_expired`           | More than three minutes passed                                    | The checkout refreshes it                                      |
| `price_moved`             | A price passed the limit the customer approved. Nothing was spent | Try again                                                      |
| `own_offer`               | The customer's own exchange offer is in the way                   | Cancel the offer                                               |
| `rejected_transaction`    | The transaction is not exactly this payment                       | Start again from the checkout                                  |
| `sponsorship_denied`      | A spending limit was reached, or the network is closed            | Wait, or see [the limits](/docs/configuration#spending-limits) |
| `payments_paused`         | The operator stopped new payments                                 | Try later                                                      |
| `bridge_unavailable`      | Circle's service did not answer, or Base is off                   | Try later. Check the status first                              |
| `payout_unavailable`      | The cash-out provider did not answer                              | Try later                                                      |
| `network_unavailable`     | Stellar or our service could not be reached                       | Check the status before you retry                              |

If anything fails after the customer approved, check the status before anyone pays again. A lost connection is not a failed payment.

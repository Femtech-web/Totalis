# Two-minute demo

| Time | On screen                                                       | Said                                                                                                    |
| ---- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 0:00 | The shop. "Signal Room", 11 USDC                                | This print costs 11 USDC. I have 4 USDC, some XLM and a few euros. Nothing I hold is enough on its own. |
| 0:15 | Buy. The checkout opens. Choose "Money split across currencies" | The shop uses Totalis. It is a separate site with its own server.                                       |
| 0:28 | Three balances fill the bar                                     | It checked what each balance is really worth right now and found a mix that comes to exactly 11.        |
| 0:42 | Open "Limits and route"                                         | These are the most each one can cost. If a price moves past that, nothing happens at all.               |
| 0:52 | Pay. Receipt                                                    | One approval, one transaction. The shop received 11 USDC, exactly.                                      |
| 1:05 | Back to the shop: "Paid. Your print is in the queue"            | The shop did not take our word for it. Its server read the payment from Stellar.                        |
| 1:15 | "XLM you would rather keep". Select Borrow                      | If I would rather not sell my XLM, I can borrow the gap. I see the cost and the risk before I agree.    |
| 1:35 | The study on the home page                                      | On mainnet, 719 of the accounts we sampled could pay 10 USDC in USDC. With any balance, 1,010 could.    |
| 1:50 | The two-call code sample                                        | For a merchant it is two calls: create the payment, then verify it.                                     |

Before recording: run `pnpm testnet:maintain`, use a private window at 1440 by 900, and open each page
once so nothing loads for the first time on camera.

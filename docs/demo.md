# Three-minute demo

| Time | On screen                                                       | Said                                                                                                                        |
| ---- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 0:00 | The shop. "Signal Room", 11 USDC                                | This print costs 11 USDC. I have 4 USDC, some XLM and a few euros. Nothing I hold is enough on its own.                     |
| 0:14 | Buy. The checkout opens. Choose "Money split across currencies" | The shop uses Totalis. It is a separate site with its own server.                                                           |
| 0:26 | Three balances fill the bar                                     | It checked what each balance is really worth right now and found a mix that comes to exactly 11.                            |
| 0:38 | Open "Limits and route"                                         | These are the most each one can cost. If a price moves past that, nothing happens at all.                                   |
| 0:48 | Pay. Receipt                                                    | One approval, one transaction. The shop received 11 USDC, exactly.                                                          |
| 0:58 | Back to the shop: "Paid. Your print is in the queue"            | The shop did not take our word for it. Its server read the payment from Stellar.                                            |
| 1:08 | Home. "Money in an investment". Tick to agree. Pay              | Another customer keeps savings in a tokenized Treasury. Nothing is sold until they agree, and only the part that is needed. |
| 1:26 | Home. "XLM you would rather keep". Select Borrow                | Someone else would rather not sell. They can borrow the gap, and they see the cost and the risk first.                      |
| 1:44 | Home. "A shop that wants its money on Base". Approve twice      | This shop banks on Base. The customer still pays from Stellar. It counts as paid only when Base shows the money.            |
| 2:08 | Assets, switched to Mainnet                                     | These are real tokenized treasuries, priced live. Some can pay a bill today, some cannot, and we say which.                 |
| 2:20 | The study on the home page                                      | We sampled real accounts. 719 could pay 10 USDC in USDC. With any balance, 1,010 could. For euros it was 31, and 999.       |
| 2:35 | Developers                                                      | For a merchant it is one package and two calls: create the payment, then verify it.                                         |
| 2:46 | Home                                                            | Whatever the customer holds, the merchant receives exactly what they asked for. That is Totalis.                            |

If you have MetaMask with test USDC on Base Sepolia, you can replace 1:44 with paying a Stellar shop from
Base: open a request, choose "Pay with USDC on Base", approve, and show the receipt.

Before recording: run `pnpm testnet:maintain`, use a private window at 1440 by 900, and open each page
once so nothing loads for the first time on camera.

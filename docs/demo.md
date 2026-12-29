# Demo, about two and a half minutes

| Time | On screen                                                            | Said                                                                                                                        |
| ---- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 0:00 | Halden, the shop. "Signal Room", 11 USDC                             | This print costs 11 USDC. I have 4 USDC, some XLM and a few euros. Nothing I hold is enough on its own.                     |
| 0:14 | Buy. The checkout opens. Choose "Money split across currencies"      | The shop uses Totalis. It checks what I hold and finds a mix that comes to exactly 11.                                      |
| 0:30 | Pay. Receipt                                                         | One approval, one transaction, and no gas. Totalis covers the network fee. The shop received exactly 11 USDC.               |
| 0:44 | Back to the shop: "Paid. Your print is in the queue"                 | The shop did not take our word for it. Its server read the payment from Stellar.                                            |
| 0:54 | Home. "Money in an investment". Tick to agree. Pay                   | Another customer keeps savings in a tokenized Treasury. Nothing is sold until they agree, and only the part that is needed. |
| 1:12 | Home. "XLM you would rather keep". Select Borrow. Do not pay         | Someone else would rather not sell. They can borrow the gap, and they see the cost and the risk first.                      |
| 1:26 | Recorded on mainnet: the 1 USDC paid from XLM, then the transaction  | This is Stellar mainnet, with real money. The merchant asked for 1 USDC, I paid with XLM, and they received exactly 1 USDC. |
| 1:44 | Recorded on mainnet: the 1 USDC paid from Base with OKX, then "Paid" | And this one started on Base. The merchant still receives USDC on Stellar, seconds after it leaves Base.                    |
| 2:04 | Developers                                                           | For a merchant it is one package and two calls: create the payment, then verify it.                                         |
| 2:16 | Home                                                                 | Whatever the customer holds, the merchant receives exactly what they asked for. That is Totalis.                            |

Say on screen which parts are testnet and which are mainnet.

Before recording: run `pnpm testnet:maintain`, use a private window at 1440 by 900, and open each page
once so nothing loads for the first time on camera.

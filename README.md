# Totalis

**Pay with the value you already own.**

Totalis is universal asset-funded checkout infrastructure for Stellar. Customers pay with eligible assets
they already hold, while merchants receive exactly what they request.

A merchant asks for an exact amount. The customer pays it with one balance, several together, part of an
investment, credit against something they would rather keep, or USDC on Base. The merchant is paid in their
own account. There is no new wallet, no deposit and nobody holding the money in between.

**Paying on Stellar is gasless.** Totalis covers the network fee, so customers need no spare XLM. From Base, they
pay Base's own small fee in ETH, and Totalis covers the Stellar side.

[**Watch the film**](https://youtu.be/wwSxULQCQcM) (2 min 40) ·
[**Make a payment, no wallet needed**](https://totalis.femdev.site) ·
[Buy a print from Halden, our example shop](https://halden.femdev.site) ·
[Documentation](https://totalis.femdev.site/docs) ·
[npm](https://www.npmjs.com/package/@usetotalis/checkout) ·
[Evidence](docs/evidence/README.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/checkout-dark.png" />
  <img alt="The Totalis checkout. A 10 USDC invoice is covered by 4 USDC, some XLM and some EURC, with one button to pay." src="docs/media/checkout-light.png" />
</picture>

The invoice is 10 USDC. This customer has 4 USDC, a little XLM and a few euros. They approve once, and the
shop receives 10 USDC. (This is testnet, where XLM trades at a price of its own.)

## The moment it is for

You reach the last step of a purchase. You have enough money. It is just not in the currency the shop
asked for.

Today you leave, find an exchange, convert something, come back and hope the price has not moved. Among
695 active accounts we looked at on Stellar mainnet, 28 had recently converted one asset and then paid
someone with it within 15 minutes, typically 30 seconds later.

Totalis turns that detour into one approval on the payment page.

## One promise, five kinds of customer

![Five customers hold different things: only euros, a bit of everything, an investment, XLM they want to keep, and money on Base. Totalis turns each into the same result, a merchant who receives exactly 11 USDC.](docs/media/one-outcome.png)

A merchant receives the exact asset they asked for, even when the customer:

| The customer…                             | What Totalis does                                                | A recorded payment                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| holds a **different currency**            | Converts just enough on the way to the merchant                  | [Holds USDC and no euros. The shop gets 5 EURC](https://stellar.expert/explorer/testnet/tx/4c41214260a435d5eb4b45855f95d9f9df6c81138b5ad39c19828a019f2d6094)                                                                                                                                                            |
| holds **several assets**, none enough     | Combines them in one transaction                                 | [USDC, XLM and EURC become 10 USDC](https://stellar.expert/explorer/testnet/tx/82a1152e0aea75b529d31c619507c0547472f6f2a42f0fb53cbe2cc07514bf5a)                                                                                                                                                                        |
| holds an **eligible investment**          | Sells only the part that is needed, and only after they agree    | [Part of a tokenized treasury pays the last 2 USDC](https://stellar.expert/explorer/testnet/tx/f3f5af0a120fdb3d6f6d72dea909ef407735e00c27b9ac39cff8ffa2f847f8ba). [Half a share of a practice fund pays 6](https://stellar.expert/explorer/testnet/tx/b8df01f789fa2e2f63cfb34f3c665d3da5d1727e81ce11be07f09e805a22f60d) |
| wants to **keep an asset** and use credit | Borrows the missing part against it, once they accept every term | [4 USDC of their own and 6 borrowed](https://stellar.expert/explorer/testnet/tx/232f80c0e0339a309a5f1a07348097389cd6cec07e13dc5805548b4d2756ecee)                                                                                                                                                                       |
| holds **funds on another blockchain**     | Brings USDC from Base straight to the merchant's Stellar account | [Sent on Base](https://sepolia.basescan.org/tx/0x511d48b5ea61af243c7264273426d26b23892862f25be68f97f15417f1711c9a), [received on Stellar](https://stellar.expert/explorer/testnet/tx/c1d8d116237d2072dc16abff45c0aa2094f14658942b2c27e996ffb001f7be48) 13 seconds later                                                 |

It is one product because everything around those five is shared. They all start from the same payment
link, go through the same checkout and end in the same receipt. The merchant adds one package and never
has to know which kind of customer arrived.

The merchant can be somewhere else too. They can ask for USDC on Base, and a customer can still
[pay from Stellar](https://stellar.expert/explorer/testnet/tx/be31e406c36f79c3c363208e2e694cf2abb822f8999f3031e2b860f8ca36bcc2).

## Try it

Payments run on Stellar testnet with test money. The [home page](https://totalis.femdev.site)
opens a practice wallet for you, so there is nothing to install. None of these wallets can simply pay
the bill:

| Practice wallet                              | What you will see                                           |
| -------------------------------------------- | ----------------------------------------------------------- |
| 4 USDC, some XLM, 3 EURC                     | All three combined into one payment                         |
| 4 USDC, 120 XLM the owner would rather keep  | A choice: convert some XLM, or borrow 6 USDC against it     |
| 4 USDC, plus 8 USDC sent but not yet claimed | The 8 USDC claimed and spent, with one approval             |
| 4 USDC and 20 practice Treasury tokens       | Part of them sold, only after you agree                     |
| 4 USDC and 3 shares of a practice fund       | About half of one share sold, only after you agree          |
| The first wallet, and a shop that is on Base | Payment from Stellar, and USDC arriving at the shop on Base |

Then use the app with your own wallet or without one:

- **[Request payment](https://totalis.femdev.site/app)** makes a link anyone can pay, and shows
  when it is paid.
- **[Purchasing power](https://totalis.femdev.site/app/power)** shows what a wallet can really
  spend today, and why the rest cannot be used.
- **[Assets](https://totalis.femdev.site/assets)** asks the mainnet market, every minute, which
  tokenized investments could pay a bill right now.

Varial (formerly Freighter), xBull, LOBSTR, Albedo, Hana and Rabet connect on Stellar. MetaMask, OKX
Wallet and any other Ethereum wallet in the browser connect on Base.

## How it works

![A merchant asks for 10 USDC. The checkout reads the wallet and live markets and plans the mix. The customer signs once. One Stellar transaction pays the merchant exactly 10 USDC, or nothing moves.](docs/media/how-it-works.png)

Two kinds of payment, and they finish differently:

- **On Stellar, one transaction.** Every conversion, any loan and the payment happen together or not at all,
  and it is final in about five seconds. Stellar itself refuses a second payment from balances for the same
  request.
- **To or from Base, in steps.** The money leaves one network, Circle signs for it, and it arrives on the
  other, usually within a minute. Totalis calls it paid only when it has arrived. Our server finishes the
  delivery even if the customer closes the page.

## See it in a shop: Halden Print Room

A checkout is only useful inside somebody else's shop, so we built one.
[**Halden Print Room**](https://halden.femdev.site) sells three art prints. It has its own design,
its own server and its own Stellar account. All it has from us is the `@usetotalis/checkout` package.

![Three real screens. A customer presses Buy on a 10 USDC print. The Totalis checkout covers it with 4 USDC, some XLM and some EURC. The shop checks the ledger and says the print is in the queue.](docs/media/halden.png)

This is a [real testnet purchase](https://stellar.expert/explorer/testnet/tx/b5ffea576694371805ac06761b2762e9f460eaae76efed01dae5154563292caf).
You can make the same one in a minute. Open the shop, press **Buy this print**, and pick a practice wallet.

Here is what the shop does at each step:

| Step                       | What the shop does                                                                                                   | Its code                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| The customer presses Buy   | Its server looks up the price in its own catalogue, so the browser cannot change it, and calls `createPayment`       | [orders/route.ts](examples/storefront/app/api/orders/route.ts)          |
| The checkout opens         | `openCheckout` shows Totalis in its own window. The customer sees whose bill it is, picks a wallet and approves once | [shop.tsx](examples/storefront/components/shop.tsx)                     |
| The customer comes back    | Its server calls `verifyPayment`, which reads the ledger. The right amount must have arrived for this order          | [confirm/route.ts](examples/storefront/app/api/orders/confirm/route.ts) |
| The order is ready to ship | `fulfilOnce` starts the print one time only, even if the page asks again                                             | [confirm/route.ts](examples/storefront/app/api/orders/confirm/route.ts) |

Nothing in the shop's code mentions XLM, euros, investments, credit or Base. It asks for USDC, and every
kind of customer in this README can pay it.

We also tried to cheat it. We sent the payment for one print twice, and the checkout refused the second. We
used a cheaper order to claim a dearer print, and the shop refused that.
[Both are recorded](docs/evidence/README.md).

Halden is a sample. It uses test money, ships nothing, and remembers its orders only until its server
restarts. A real shop would keep them in its own database.

## Add it to your own shop

```bash
npm install @usetotalis/checkout
```

```ts
import { fulfilOnce, Totalis } from "@usetotalis/checkout";

const totalis = new Totalis({
  network: "testnet",
  account: "G...", // your own account, or baseAccount("testnet", "0x...")
});

// 1. Ask for an exact amount, and send the customer to payment.url
const payment = totalis.createPayment({
  amount: "24.50",
  title: "Tide Table, A3",
  reference: "HPR-1042",
});

// 2. Read the answer from the ledger, and ship once
const result = await totalis.verifyPayment(payment.token, {
  amount: "24.50",
  reference: "HPR-1042",
});
if (result.status === "paid") {
  await fulfilOnce(store, result.id, () => ship());
}
```

There is no API key and no account to open with us. The request is inside the link, and `verifyPayment`
reads the public ledger directly, so a merchant does not have to trust our word.
[Start here](https://totalis.femdev.site/docs/quickstart), or copy from
[Halden's source](examples/storefront).

## How we tried to break it

We tested each promise on the public testnet, including payments that were meant to fail. Seventeen runs are
[recorded with their transactions](docs/evidence/README.md), and `pnpm evidence:verify` checks them against
the public ledgers without using Totalis's own code.

| The promise                  | What we did                                                       | What happened                                                                                                                                                                                                                                                                             |
| ---------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All of it, or none of it     | Broke the last conversion of three                                | [Everything was undone](https://stellar.expert/explorer/testnet/tx/6b7cc0b58c2e07835719e0c04bc8fc9d56af9366d04b5828d40674b17433c86f). No balance changed                                                                                                                                  |
| Paid once                    | Had two customers pay the same request in the same moment         | Stellar [took one](https://stellar.expert/explorer/testnet/tx/ecef3afdab441ea69f9716476679ddff93920c1ff9619022b33676ea9aef8747) and [refused the other](https://stellar.expert/explorer/testnet/tx/96f6e88585af84e18bf849385a2bd6ec8ae4563dd165ece5731f125dc196e139), who kept everything |
| No debt without a payment    | Took away part of the customer's money after they approved a loan | [No loan, no collateral, no payment](https://stellar.expert/explorer/testnet/tx/51de6c34b638635bfc7276abdfeddc2aea1c7132c1e16f19d0cf5751c13b62b0)                                                                                                                                         |
| Gasless on Stellar           | Emptied the customer's XLM first                                  | [Paid](https://stellar.expert/explorer/testnet/tx/3c24fea02600d11306a4f8a6bfcb6249ad0ad16b1e1c61eac231c96d3dacdd80). The checkout covers the network fee                                                                                                                                  |
| A payment from Base finishes | Closed the page two seconds after paying, on the live site        | [The merchant was paid](https://stellar.expert/explorer/testnet/tx/eceffd18a122c069850b0e2f7e29cd7781e2aca1ba58fc27e5b4041caef25057) 12 seconds after the money left Base                                                                                                                 |
| A shop cannot be tricked     | Paid for a cheap order and claimed an expensive one               | The shop refused it. [The real order](https://stellar.expert/explorer/testnet/tx/eca9e52ee06e0ea9c6c27809abecc96a82c0bac19aa98d5c95b06808007e2f10) was accepted                                                                                                                           |

## Could more people pay?

We sampled 3,032 accounts that recently paid someone on Stellar mainnet, and ran the same planner on
their balances at live prices.

![For a 10 USDC invoice, 719 accounts hold enough already and 1,010 can pay with Totalis. For a 10 EURC invoice it is 31 and 999.](docs/media/study.png)

A merchant who asks for dollars could be paid by 40% more of these accounts. A merchant who asks for euros
could be paid by 999 instead of 31. A second random sample gave almost the same result.

Two things we did not expect, and report because they matter:

- Nearly all of the gain comes from paying with **one other** balance, usually XLM. Combining several
  was essential for only 4 of those accounts.
- This measures who could pay, not who would. It says nothing about abandoned checkouts.

[Method, limits and how Totalis compares with other products](docs/market-study.md).

## What is open, and where

| Capability                           | Testnet                       | Mainnet                                                                                                                       |
| ------------------------------------ | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Prices, wallet checks and assets     | Open                          | **Open**, live and read only                                                                                                  |
| Paying from Stellar balances         | **Open**                      | **Invited accounts**, at most 8 USDC, with one stop switch                                                                    |
| Paying from USDC on Base             | **Open**                      | **Invited accounts**, at most 8 USDC, with a switch of its own                                                                |
| Selling part of a tokenized treasury | **Open**, practice assets     | **Invited accounts**, for treasuries that have buyers. USTRY, CETES, TESOURO and USDY had them on 29 December 2026            |
| Paying with tokenized shares         | **Open**, a practice fund     | **Not possible yet.** WisdomTree's genuine funds have no buyers on Stellar's market. They start working when one appears      |
| Withdrawing to a bank                | **Provider sandbox**, no bank | **Naira, for invited accounts**, through LINK, while the market cost stays under 3%. It was right at that edge when we looked |
| Borrowing the missing part           | **Open**                      | **Closed.** The Blend pools we read were paused or frozen, and the contract is not audited                                    |
| Being paid on Base                   | **Open**                      | **Closed** until the contract is audited                                                                                      |

Both ways of paying have moved real money, on 29 December 2026, between accounts of ours:

- **From Stellar:** the merchant received [exactly 1 USDC from 9.0427631 XLM](https://stellar.expert/explorer/public/tx/63d7a08bf7007cb62487ecd73a3468ee7b392124c95d0d522fc908be1a2504ad), approved once in the Varial wallet. Totalis paid the network fee of 0.00006 XLM.
- **From Base:** 1.000131 USDC [left an OKX wallet on Base](https://basescan.org/tx/0x63903747ff143f212a89c0347e035da82772efbf254e6bd3e3274f6af6f7c878) and [1.000001 USDC reached the merchant on Stellar](https://stellar.expert/explorer/public/tx/ed07dbfae1130ead37f094a27165bb4819a05f580042e1c62c6310d26eded635) 7 seconds later.

Payments stay limited to invited accounts while we open gradually. No naira withdrawal has been made yet. The
settlement contract has not been independently audited. [Everything Totalis does not do](docs/limitations.md).

## Where it goes from here

More kinds of value keep arriving on Stellar: other currencies, treasuries, funds. The DTCC
[plans to bring tokenized US securities](https://www.coindesk.com/business/2026/05/27/dtcc-plans-to-bring-tokenized-assets-to-stellar-in-latest-wall-street-blockchain-push)
there in 2027. Each is easy to hold and hard to spend, because no shop
will price a print in all of them.

Totalis lets a shop keep one price in one currency. When a new asset has a known issuer, permission to
move and real buyers, it can become a way to pay, and the merchant changes nothing.

Who can use it:

- **Shops and freelancers** who want dollars or euros from customers anywhere on Stellar
- **Wallets and apps** that want a pay button for everything their users hold, not only stablecoins
- **Issuers** of stablecoins, treasuries and funds who want their token to be useful at a checkout
- **Businesses on Base** that want Stellar customers, and the other way round

What comes next, and what each step is waiting for:

| Next                        | What it needs                                                                                      |
| --------------------------- | -------------------------------------------------------------------------------------------------- |
| Open mainnet to more people | More real payments between invited accounts, then an independent audit of the contract             |
| Credit with real assets     | A mainnet lending pool that accepts new loans. The code reads their status live                    |
| Tokenized shares on mainnet | Buyers on the open market, or a redemption route agreed with the issuer. The code is ready         |
| Larger bank payouts         | More NGNC for sale, or a provider that pays banks from USDC directly and has approved us to use it |
| More chains                 | Circle's protocol reaches others. Each one needs its own tests before we offer it                  |

## System design

![The merchant's site creates a payment and verifies it. The Totalis checkout plans, submits and delivers. Stellar settles through a classic payment or a contract, with Blend for loans and Circle for USDC to and from Base.](docs/media/system-design.png)

There is no database. The request lives in its link and the receipt lives on the ledger, so there is no
customer data for us to lose. [Architecture](docs/architecture.md) explains the planner, how each payment
settles and how it recovers when something goes wrong.

```
packages/core         reading wallets, pricing, planning, building, checking payments
packages/checkout     what a merchant installs
apps/web              hosted checkout, app and documentation
examples/storefront   an independent shop
contracts/settlement  Soroban contract for credit and for payments to other chains
analysis              the mainnet study
scripts               testnet setup, evidence, SDK check, operations, deployment
```

## Run it

You need Node 22, pnpm 11 and, for the contract tests, Rust.

```bash
pnpm install
pnpm testnet:setup      # creates and funds testnet accounts, writes apps/web/.env.local
pnpm dev                # checkout on http://localhost:3000
```

In a second terminal, the example shop:

```bash
pnpm --filter @usetotalis/checkout build
pnpm dev:storefront     # shop on http://localhost:3001
```

| Command                 | What it does                                                             |
| ----------------------- | ------------------------------------------------------------------------ |
| `pnpm verify`           | Lint, formatting, types, all tests, contract tests and builds            |
| `pnpm evidence`         | Runs the scenarios above on testnet and records them                     |
| `pnpm evidence:verify`  | Checks the recorded transactions against the public ledgers              |
| `pnpm sdk:check`        | Installs the packed SDK in a new project and uses it there               |
| `pnpm mainnet:rehearse` | Runs the real mainnet server code and limits, with testnet money         |
| `pnpm mainnet:check`    | Says what a mainnet payment between two accounts still needs. Reads only |
| `pnpm testnet:maintain` | Refreshes test prices and returns the sponsor's reserves                 |
| `pnpm ops:pause`        | Stops or resumes all new payments at once                                |
| `pnpm analysis`         | Repeats the mainnet study. Reads only                                    |

`testnet:setup` issues its own test euro. To use the settlement contract with new accounts, run
`pnpm testnet:deploy` as well.

## Read more

[Architecture](docs/architecture.md) · [Evidence](docs/evidence/README.md) ·
[Mainnet study](docs/market-study.md) · [Limitations](docs/limitations.md) ·
[Deployment](docs/deploy.md) · [Report a security problem](SECURITY.md)

Built on [Stellar](https://stellar.org), with [Blend](https://blend.capital) for credit,
[Circle's transfer protocol](https://developers.circle.com/cctp) for USDC between chains, and test
treasuries issued by [Etherfuse](https://etherfuse.com).

MIT licensed. The bundled PP Neue Montreal fonts are [not included in that](apps/web/app/fonts/README.md).

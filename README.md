# Totalis

**Pay with the value you already own.**

A customer owes 10 USDC. They hold 4 USDC, some XLM and a few euros. No single balance is enough, so
today they leave, or go and exchange something first. Totalis turns those balances into one exact
payment. The merchant receives 10.0000000 USDC, straight into their own Stellar account.

There is no new wallet, no deposit and nobody holding the money in between.

![How Totalis works: a merchant asks for 10 USDC, the checkout plans a mix of balances, the customer signs once, and one Stellar transaction pays the merchant exactly](docs/media/how-it-works.png)

## Try it

Payments run on Stellar testnet with test money. You do not need a wallet: the home page opens three
practice wallets that cannot simply pay a 10 USDC invoice.

| Practice wallet                              | What the checkout does                                     |
| -------------------------------------------- | ---------------------------------------------------------- |
| 4 USDC, 36.5 XLM, 3 EURC                     | Combines all three into one payment                        |
| 4 USDC, 120 XLM the owner would rather keep  | Offers to convert some XLM, or to borrow 6 USDC against it |
| 4 USDC, plus 8 USDC sent but not yet claimed | Claims the 8 USDC and pays with it, with one approval      |

Varial (formerly Freighter), xBull, LOBSTR, Albedo, Hana and Rabet can connect too, set to testnet.

## What we can show

Each of these ran on testnet and was checked again by a separate script that shares no code with
Totalis. [All eight, with transactions](docs/evidence/README.md).

- A payment that no single balance could fund, settled to the last decimal.
- A payment that failed halfway. Every balance stayed the same.
- An expired quote, refused by our server and by Stellar itself.
- A customer with no spendable XLM, paying anyway because the fee is sponsored.
- A payment part-funded by a real [Blend](https://blend.capital) loan, and one where the loan failed
  and left no debt.
- A purchase from [a separate shop](examples/storefront) that has its own server and only uses the
  published package.

## Does anyone need it?

We sampled 3,032 accounts that recently paid someone on Stellar mainnet and ran the same planner on
their balances at live prices.

| Invoice | Can pay holding that asset | Can pay with Totalis |
| ------- | -------------------------- | -------------------- |
| 10 USDC | 719                        | 1,010 (40% more)     |
| 10 EURC | 31                         | 999                  |

A second random sample gave 39% more for USDC. Two things we did not expect to find, and report
because they matter:

- Nearly all of the gain comes from paying with **one other** balance, usually XLM. Combining several
  was essential for only 4 of those accounts.
- This shows who could pay, not who would. It says nothing about abandoned checkouts.

[Method, limits and how it compares with other products](docs/market-study.md).

## Accept a payment

```ts
import { Totalis } from "@totalis/checkout";

const totalis = new Totalis({
  checkoutUrl: "https://your-totalis-host",
  network: "testnet",
  account: "G...", // your own account
  asset: "USDC:G...",
});

const payment = totalis.createPayment({
  amount: "10",
  title: "Tide Table, A3",
  reference: "HPR-1042",
});
// Send the customer to payment.url. Later:

const result = await totalis.verifyPayment(payment.token, {
  amount: "10",
  reference: "HPR-1042",
});
if (result.status === "paid") ship();
```

There is no API key. The request is inside the link, and `verifyPayment` reads the answer from
Stellar. The [package README](packages/checkout/README.md) covers the popup, the script tag and plain
HTTP.

## Run it

You need Node 22, pnpm 11 and, for the contract tests, Rust.

```bash
pnpm install
pnpm testnet:setup      # creates and funds testnet accounts, writes apps/web/.env.local
pnpm dev                # checkout on http://localhost:3000
```

In a second terminal, the example shop:

```bash
pnpm --filter @totalis/checkout build
pnpm dev:storefront     # shop on http://localhost:3001
```

| Command                 | What it does                                                  |
| ----------------------- | ------------------------------------------------------------- |
| `pnpm verify`           | Lint, formatting, types, all tests, contract tests and builds |
| `pnpm evidence`         | Runs the scenarios above on testnet and records them          |
| `pnpm evidence:verify`  | Checks the recorded transactions against the public ledger    |
| `pnpm testnet:maintain` | Moves test prices back to mainnet's and reports what is left  |
| `pnpm analysis`         | Repeats the mainnet study. Read only                          |

`testnet:setup` issues its own test euro. To use the settlement contract with new accounts, run
`pnpm testnet:deploy` as well.

## Where things are

```
packages/core         reading wallets, pricing, planning, building, checking payments
packages/checkout     what a merchant installs
apps/web              hosted checkout, request page, wallet check, developer guide
examples/storefront   an independent shop
contracts/settlement  Soroban contract for payments that include credit
analysis              the mainnet study
scripts               testnet setup, evidence, deployment
```

[How it is built](docs/architecture.md) · [What it does not do](docs/limitations.md) ·
[Deploying it](docs/deploy.md)

## Licence

MIT. The bundled PP Neue Montreal fonts are not included in that; see [LICENSE](LICENSE).

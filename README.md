# Totalis

**Pay with the value you already own.**

Totalis is checkout for Stellar. A merchant asks for an exact amount. The customer pays from what they
already hold: one balance, several together, part of an investment, or credit against something they
would rather keep. The merchant receives exactly what they asked for, in their own account.

There is no new wallet, no deposit and nobody holding the money in between.

[Try it](https://totalis-checkout.vercel.app) ·
[Buy from a separate shop](https://totalis-storefront.vercel.app) ·
[Documentation](https://totalis-checkout.vercel.app/docs)

![How Totalis works: a merchant asks for 10 USDC, the checkout plans a mix of balances, the customer signs once, and one Stellar transaction pays the merchant exactly](docs/media/how-it-works.png)

## Try it

Payments run on Stellar testnet with test money. You do not need a wallet. The home page opens practice
wallets that cannot simply pay the invoice:

| Practice wallet                              | What the checkout does                                     |
| -------------------------------------------- | ---------------------------------------------------------- |
| 4 USDC, some XLM, 3 EURC                     | Combines all three into one payment                        |
| 4 USDC, 120 XLM the owner would rather keep  | Offers to convert some XLM, or to borrow 6 USDC against it |
| 4 USDC, plus 8 USDC sent but not yet claimed | Claims the 8 USDC and pays with it, with one approval      |
| 4 USDC and 20 stand-in Treasury tokens       | Sells part of them, only after the owner agrees            |
| The first wallet, and a shop that is on Base | Pays from Stellar. The shop receives USDC on Base          |

If you have MetaMask with USDC on Base Sepolia, "A customer whose USDC is on Base" pays a shop on Stellar
from there.

Varial (formerly Freighter), xBull, LOBSTR, Albedo, Hana and Rabet can connect too, set to testnet.

## What we can show

Each of these ran on testnet and was checked again by a script that shares no code with Totalis.
[All fourteen, with transactions](docs/evidence/README.md).

- **Exact.** A payment that no single balance could fund, settled to the last decimal.
- **All or nothing.** A payment that failed halfway. Every balance stayed the same.
- **Once.** Two customers paid the same request in the same moment. Stellar took one and returned the
  other whole.
- **From an investment.** A customer sold part of a tokenized treasury, issued by
  [Etherfuse](https://etherfuse.com)'s own sandbox, and kept the rest.
- **With credit.** A payment part-funded by a real [Blend](https://blend.capital) loan, and one where
  the loan failed and left no debt.
- **Across chains.** A customer paid from Stellar balances and the merchant received exact USDC on Base,
  through [Circle's transfer protocol](https://developers.circle.com/cctp).
- **To local currency, in a sandbox.** A merchant cashed out through a Stellar anchor. It reported the
  payout complete. No bank was paid.
- **On someone else's site.** A purchase from [a separate shop](examples/storefront) with its own server.

What is not open: mainnet payments, mainnet credit, and any real bank payout.
[Everything Totalis does not do](docs/limitations.md).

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

```bash
npm install @usetotalis/checkout
```

```ts
import { fulfilOnce, Totalis } from "@usetotalis/checkout";

const totalis = new Totalis({
  network: "testnet",
  account: "G...", // your own account, or baseAccount("testnet", "0x...")
});

const payment = totalis.createPayment({
  amount: "24.50",
  title: "Tide Table, A3",
  reference: "HPR-1042",
});
// Send the customer to payment.url. Later:

const result = await totalis.verifyPayment(payment.token, {
  amount: "24.50",
  reference: "HPR-1042",
});
if (result.status === "paid") {
  await fulfilOnce(store, result.id, () => ship());
}
```

There is no API key. The request is inside the link, and `verifyPayment` reads the answer from the
ledger. [Start here](https://totalis-checkout.vercel.app/docs/quickstart).

## How it is built

![System design: the merchant's site, the Totalis checkout, and Stellar with Blend and Circle](docs/media/system-design.png)

There is no database. [Architecture](docs/architecture.md) explains the planner, the two ways a payment
settles, and how it recovers when something goes wrong.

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

| Command                 | What it does                                                  |
| ----------------------- | ------------------------------------------------------------- |
| `pnpm verify`           | Lint, formatting, types, all tests, contract tests and builds |
| `pnpm evidence`         | Runs the scenarios above on testnet and records them          |
| `pnpm evidence:verify`  | Checks the recorded transactions against the public ledgers   |
| `pnpm sdk:check`        | Installs the packed SDK in a new project and uses it there    |
| `pnpm testnet:maintain` | Refreshes test prices and returns the sponsor's reserves      |
| `pnpm ops:pause`        | Stops or resumes all new payments at once                     |
| `pnpm analysis`         | Repeats the mainnet study. Read only                          |

`testnet:setup` issues its own test euro. To use the settlement contract with new accounts, run
`pnpm testnet:deploy` as well.

## Where things are

```
packages/core         reading wallets, pricing, planning, building, checking payments
packages/checkout     what a merchant installs
apps/web              hosted checkout, app, and documentation
examples/storefront   an independent shop
contracts/settlement  Soroban contract for credit and for payments to other chains
analysis              the mainnet study
scripts               testnet setup, evidence, SDK check, operations, deployment
```

[Architecture](docs/architecture.md) · [Limitations](docs/limitations.md) ·
[Deployment](docs/deploy.md) · [Report a security problem](SECURITY.md)

## Licence

MIT. The bundled PP Neue Montreal fonts are not included in that; see [LICENSE](LICENSE).

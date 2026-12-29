You can use our hosted checkout, or run your own copy. It is one Next.js app without a database. [Deployment steps](https://github.com/Femtech-web/Totalis/blob/main/docs/deploy.md).

## Run it

```bash Terminal
git clone https://github.com/Femtech-web/Totalis.git
cd Totalis
pnpm install
pnpm testnet:setup   # makes testnet accounts and writes apps/web/.env.local
pnpm dev             # http://localhost:3000
```

Then point the SDK at it with `checkoutUrl`.

## Settings

| Variable                 | Needed               | Meaning                                  |
| ------------------------ | -------------------- | ---------------------------------------- |
| `TOTALIS_SPONSOR_SECRET` | Yes                  | A testnet account that pays network fees |
| `TOTALIS_FAUCET_SECRET`  | For practice wallets | A testnet account that funds them        |
| `NEXT_PUBLIC_SITE_URL`   | Yes                  | Your public address                      |
| `NEXT_PUBLIC_SHOP_URL`   | No                   | Adds a link to an example shop           |

These are your own server's keys. The checkout never asks for a customer's key or yours as a merchant.

The sponsor can spend its own XLM on fees. It cannot change a payment or send one anywhere else.

## Spending limits

The server reads the sponsor's account before each payment, so the limits hold across restarts and across servers.

| Limit                                 | Testnet | Mainnet pilot |
| ------------------------------------- | ------- | ------------- |
| Network fees each day                 | 100 XLM | 2 XLM         |
| Payments from one wallet each day     | 40      | 5             |
| XLM set aside to stop double payments | 4,000   | 45            |
| Stops when the balance falls below    | 100 XLM | 5 XLM         |

Two servers that accept payments in the same second can pass a limit by those few payments.

Each payment sets aside 1.5 XLM of the sponsor's money. It comes back after the request expires, when you run:

```bash Terminal
pnpm ops:release testnet
```

## Mainnet

Mainnet has two separate switches, both off unless an operator turns them on.

### The mainnet pilot

Paying from Stellar balances is only for a small group of invited accounts. It stays off unless an operator sets all three of these on purpose:

| Variable                         | Meaning                                                |
| -------------------------------- | ------------------------------------------------------ |
| `TOTALIS_MAINNET_PILOT`          | Must be exactly `on`                                   |
| `TOTALIS_PILOT_ACCOUNTS`         | The accounts allowed to take part, separated by commas |
| `TOTALIS_MAINNET_SPONSOR_SECRET` | A mainnet account used for nothing else                |

Even then:

- The payer and the merchant must both be on the list.
- A payment can be 8 USDC at most. `TOTALIS_PILOT_MAX` can lower that, never raise it.
- Only balances can be used. Credit and payments to Base stay off.
- The naira cash out opens only when LINK's minimum fits under this limit and the exchange loses less than 3%. [The price did not fit](/docs/cash-out#nigerian-naira) on 29 December 2026.
- A testnet key can never sign for mainnet.

`pnpm mainnet:rehearse` runs the same server code and limits with testnet money. `pnpm mainnet:check` says what a real payment between two accounts still needs, without sending anything. [Every step](https://github.com/Femtech-web/Totalis/blob/main/docs/deploy.md#the-mainnet-pilot).

No real payment has gone through it yet. The contract is not part of the pilot and has not been audited.

### Paying from Base

`TOTALIS_MAINNET_BASE` set to `on` lets anyone pay a mainnet request with USDC on Base, up to the same limit. It is separate from the pilot because it uses only Circle's contracts, not ours. The money cannot be called back once it leaves Base.

Switching it off stops new payments. Those already on their way are still delivered, as long as the sponsor's key stays in place. No real payment has been made this way yet.

## Stop everything

This stops new payments on every server at once, without a deploy:

```bash Terminal
pnpm ops:pause testnet "Paused while we check something."
pnpm ops:pause testnet --resume
```

It writes a note on the sponsor's Stellar account, and servers refuse payments while the note is there. Customers see your message. Payments already sent will still settle.

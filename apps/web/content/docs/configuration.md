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
pnpm testnet:maintain
```

## The mainnet pilot

Mainnet payments are closed. The code for a small pilot is there, and it stays off unless an operator sets all three of these on purpose:

| Variable                         | Meaning                                                |
| -------------------------------- | ------------------------------------------------------ |
| `TOTALIS_MAINNET_PILOT`          | Must be exactly `on`                                   |
| `TOTALIS_PILOT_ACCOUNTS`         | The accounts allowed to take part, separated by commas |
| `TOTALIS_MAINNET_SPONSOR_SECRET` | A mainnet account used for nothing else                |

Even then:

- The payer and the merchant must both be on the list.
- A payment can be 5 USDC at most. `TOTALIS_PILOT_MAX` can lower that, never raise it.
- Only balances can be used. Credit and payments to or from Base stay off.
- Listed accounts can also open a naira cash out with LINK. That is between them and LINK: the money goes from their wallet to LINK, and the limit above does not apply to it.
- A testnet key can never sign for mainnet.

We have not run a payment through it. The contract is not part of the pilot and has not been audited.

## Stop everything

This stops new payments on every server at once, without a deploy:

```bash Terminal
TOTALIS_SPONSOR=S... pnpm ops:pause testnet "Paused while we check something."
TOTALIS_SPONSOR=S... pnpm ops:pause testnet --resume
```

It writes a note on the sponsor's Stellar account, and servers refuse payments while the note is there. Customers see your message. Payments already sent will still settle.

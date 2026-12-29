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

| Variable                       | Needed               | Meaning                                                                                               |
| ------------------------------ | -------------------- | ----------------------------------------------------------------------------------------------------- |
| `TOTALIS_SPONSOR_SECRET`       | Yes                  | A testnet account that pays network fees                                                              |
| `TOTALIS_FAUCET_SECRET`        | For practice wallets | A testnet account that funds them                                                                     |
| `NEXT_PUBLIC_SITE_URL`         | Yes                  | Your public address                                                                                   |
| `NEXT_PUBLIC_SHOP_URL`         | No                   | Adds a link to an example shop                                                                        |
| `NEXT_PUBLIC_WALLETCONNECT_ID` | No                   | A free ID from [Reown](https://dashboard.reown.com). Lets customers pay from Base with a phone wallet |

These are your own server's keys. The checkout never asks for a customer's key or yours as a merchant.

The sponsor can spend its own XLM on fees. It cannot change a payment or send one anywhere else.

## Spending limits

The server reads the sponsor's account before each payment, so the limits hold across restarts and across servers.

| Limit                                 | Testnet | Mainnet |
| ------------------------------------- | ------- | ------- |
| Network fees each day                 | 100 XLM | 2 XLM   |
| Payments from one wallet each day     | 40      | 5       |
| XLM set aside to stop double payments | 4,000   | 45      |
| Stops when the balance falls below    | 100 XLM | 5 XLM   |

Two servers that accept payments in the same second can pass a limit by those few payments.

Each payment sets aside 1.5 XLM of the sponsor's money. It comes back after the request expires, when you run:

```bash Terminal
pnpm ops:release testnet
```

## Mainnet

Mainnet payments are opened gradually, to invited accounts first. They stay off until an operator sets all three of these:

| Variable                         | Meaning                                                                                             |
| -------------------------------- | --------------------------------------------------------------------------------------------------- |
| `TOTALIS_MAINNET_PILOT`          | `on`                                                                                                |
| `TOTALIS_PILOT_ACCOUNTS`         | Who can take part: Stellar `G...` accounts and Base `0x...` accounts, separated by commas or spaces |
| `TOTALIS_MAINNET_SPONSOR_SECRET` | A funded mainnet account that pays network fees, and is used for nothing else                       |

And, if you want them:

| Optional variable      | Meaning                                                        |
| ---------------------- | -------------------------------------------------------------- |
| `TOTALIS_MAINNET_BASE` | `on` also accepts USDC on Base, from the invited `0x` accounts |
| `TOTALIS_PILOT_MAX`    | Lowers the limit per payment. It can never raise it            |

What always holds:

- The payer and the merchant must both be on the list.
- A payment can be 8 USDC at most.
- Credit and payments to Base stay off, because they need the contract.
- A testnet key can never sign for mainnet.

A server reads these when it starts, so redeploy after changing them. Then ask it what is still missing. It answers with names, never values:

```bash Terminal
curl "https://your-checkout.example/api/service?network=mainnet"
```

`pnpm mainnet:check` goes further, and says what a real payment between two accounts still needs, without sending anything. [Every step](https://github.com/Femtech-web/Totalis/blob/main/docs/deploy.md#mainnet).

### Payments on their way from Base

USDC that has left Base cannot be called back, so the server always finishes delivering it, even when the customer closes the page or you switch mainnet off. It finds these payments in Base's public log, so it does not need to be told about them. This happens whenever someone uses the checkout, and twice a day through the scheduled call in `apps/web/vercel.json`. If you host it elsewhere, call this on a schedule:

```bash Terminal
curl "https://your-checkout.example/api/deliver"
```

Keep the sponsor's key in place while anything is on its way.

## Stop everything

This stops new payments on every server at once, without a deploy:

```bash Terminal
pnpm ops:pause testnet "Paused while we check something."
pnpm ops:pause testnet --resume
```

It writes a note on the sponsor's Stellar account, and servers refuse payments while the note is there. Customers see your message. Payments already sent will still settle.

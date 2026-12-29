# Deploying Totalis

Two Vercel projects from this repository. Both are Next.js, need Node 22 and have a `vercel.json` with
their build command. Turn on "Include source files outside of the Root Directory", which is the
default.

| Project    | Root Directory        | Variables                                                                                                                                        |
| ---------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Checkout   | `apps/web`            | `TOTALIS_SPONSOR_SECRET`, `TOTALIS_FAUCET_SECRET`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SHOP_URL`, and optionally `NEXT_PUBLIC_WALLETCONNECT_ID` |
| Storefront | `examples/storefront` | `TOTALIS_CHECKOUT_URL`, and `SHOP_ACCOUNT` to be paid into your own account                                                                      |

The two secrets are testnet keys. `pnpm testnet:setup` writes them to `apps/web/.env.local`. Add them in
Vercel's settings as sensitive variables.

## Steps

1. Create both projects and choose their domains. The checkout and shop link to each other, so the
   domains come first.
2. Set the variables above.
3. Deploy from a clean copy. The script leaves out local files and stops if it finds a secret:

   ```bash
   VERCEL_ORG_ID=... VERCEL_PROJECT_ID=<checkout>   scripts/deploy/vercel.sh --prod
   VERCEL_ORG_ID=... VERCEL_PROJECT_ID=<storefront> scripts/deploy/vercel.sh --prod
   ```

   `DRY_RUN=1` runs the checks and deploys nothing.

4. Buy something from the live shop, automatically, and check it on the ledger:

   ```bash
   SHOP_URL=https://<shop> pnpm evidence storefront
   pnpm evidence:verify
   ```

5. Open the home page in a private window and try each practice wallet.

## Publishing the SDK

Raise `version` in `packages/checkout/package.json`, then:

```bash
pnpm sdk:check                                   # packs it and tests it in a new, separate project
cd packages/checkout
npm login
npm publish --access public
cd ../.. && pnpm sdk:check @usetotalis/checkout  # the same test against what is on npm now
```

From 0.2.1 the SDK sends customers to totalis.femdev.site. Version 0.2.0 sends them to
totalis-checkout.vercel.app, so keep that address serving the same site, without a redirect.

## Keeping the demo alive

Run `pnpm testnet:maintain` daily while people are testing. It moves test prices back to mainnet's,
returns the reserves of finished payments to the sponsor and says how many practice wallets are left.
When it asks for more, run `pnpm testnet:setup`.

## Stopping payments

```bash
pnpm ops:pause testnet "Paused while we check something."
pnpm ops:pause testnet --resume
```

It takes effect on every server within seconds, without a deploy. The checkout shows the message.
Payments already sent still settle. The key is read from `.secrets`. On another machine, pass it as
`TOTALIS_SPONSOR`.

## Mainnet

This uses real money. It is for accounts you control or have invited, up to 8 USDC a payment. Everyone else
sees that payments are not open.

**1. Prepare the accounts.** They must be different accounts.

| Account           | What it needs                                                                                            |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| Sponsor, Stellar  | 15 XLM. Create its key with `pnpm mainnet:key`, which prints only the address. Use it for nothing else   |
| Merchant, Stellar | About 3 XLM, and it must accept Circle's USDC. Request payment can add that with your wallet, on Mainnet |
| Payer, Stellar    | Something to pay with, such as 15 XLM                                                                    |
| Payer, Base       | For a 1 USDC payment, about 1.01 USDC and a little ETH, in MetaMask or another wallet                    |

15 XLM covers about five Stellar payments at once. Each sets aside 1.5 XLM until its request expires, and the
server stops when 5 XLM are left. Delivering a payment from Base costs about 0.025 XLM.

**2. Set these on the checkout project** in Vercel, for the Production environment:

| Variable                         | Value                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------- |
| `TOTALIS_MAINNET_SPONSOR_SECRET` | The sponsor's key, as a sensitive variable. The command below copies it, unseen             |
| `TOTALIS_PILOT_ACCOUNTS`         | The merchant's `G...`, the Stellar payer's `G...` and the Base payer's `0x...`, with commas |
| `TOTALIS_MAINNET_PILOT`          | `on`                                                                                        |
| `TOTALIS_MAINNET_BASE`           | `on`, to also accept USDC on Base from the `0x...` accounts                                 |
| `TOTALIS_PILOT_MAX`              | Optional. Lowers the limit of 8 USDC. It can never raise it                                 |

```bash
# macOS. Copies the key without showing it. Paste it into Vercel, then copy something else.
node -p "JSON.parse(fs.readFileSync('.secrets/mainnet-sponsor.json')).sponsor" | tr -d '\n' | pbcopy
```

**3. Redeploy.** Vercel applies variables to new deployments only. A variable added after the last
deployment, or set for Preview only, has no effect on the live site.

**4. Check.** This names anything that is still missing, never its value:

```bash
curl "https://<checkout>/api/service?network=mainnet"
```

`closed` and `base.closed` should be `null` and `missing` empty. Then check the exact payment. It reads and
calculates, and sends nothing:

```bash
pnpm mainnet:check <Stellar payer G...> <merchant G...>    # for 1 USDC. Add an amount to test another
pnpm mainnet:check <Base payer 0x...> <merchant G...>
```

Every line should say OK.

**5. Pay.** Switch to Mainnet at the top of the site. On Request payment, ask for 1 USDC to the merchant's
address and open the link.

- From Stellar: connect the payer's wallet, read the amounts, approve once.
- From Base: choose **Pay with USDC on Base**. The wallet asks twice, first to allow Circle this exact amount,
  then to pay. The second one cannot be called back. The receipt usually appears within a minute.

Then look at the merchant's account yourself, on [stellar.expert](https://stellar.expert/explorer/public).

**6. Afterwards.** `pnpm ops:release mainnet` returns the 1.5 XLM of each expired request.

**To stop:** `pnpm ops:pause mainnet "Paused."` stops new payments on every server within seconds. Removing
`TOTALIS_MAINNET_PILOT` and redeploying closes mainnet for good. Keep `TOTALIS_MAINNET_SPONSOR_SECRET` in
place while anything is on its way from Base, because the server needs it to finish.

### When a customer closes the page

USDC that has left Base must still be delivered on Stellar. The server does this by itself: right after the
customer pays, when anyone opens a payment page, and twice a day through the scheduled calls in
`apps/web/vercel.json`. It finds unfinished payments from the last day in Base's public log. To run it at once:

```bash
curl "https://<checkout>/api/deliver"    # answers with how many it finished
```

### A naira withdrawal

It opens for invited accounts when mainnet payments are open, LINK is paying out, 10,000 NGN costs less than the
limit, and the market cost is under 3%. The [cash-out page](https://totalis.femdev.site/app/cash-out)
says which of these is in the way. The price moves during the day, so try again if it is close.

1. Use an invited Stellar account with about 7.5 USDC and 2 XLM. If it already holds 10,000 NGNC, it needs only
   the XLM.
2. On Cash out, on Mainnet, connect it and continue with 10,000 NGN. Approve the sign-in. It cannot move money.
3. Give LINK your identity and bank details, on LINK's page. LINK decides whether and when to accept them.
4. Come back. Check the price and approve buying the NGNC. It arrives in your own account.
5. Check LINK's fee and the amount, then approve sending it.
6. Wait for LINK to report it paid, and confirm it in the bank account.

You can stop after any step. Until step 5 the money is in your own account. After it, only LINK can return it.

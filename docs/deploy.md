# Deploying Totalis

Two Vercel projects from this repository. Both are Next.js, need Node 22 and have a `vercel.json` with
their build command. Turn on "Include source files outside of the Root Directory", which is the
default.

| Project    | Root Directory        | Variables                                                                                         |
| ---------- | --------------------- | ------------------------------------------------------------------------------------------------- |
| Checkout   | `apps/web`            | `TOTALIS_SPONSOR_SECRET`, `TOTALIS_FAUCET_SECRET`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SHOP_URL` |
| Storefront | `examples/storefront` | `TOTALIS_CHECKOUT_URL`, and `SHOP_ACCOUNT` to be paid into your own account                       |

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

```bash
pnpm sdk:check                                   # packs it and tests it in a new, separate project
cd packages/checkout
npm login
npm publish --access public
cd ../.. && pnpm sdk:check @usetotalis/checkout  # the same test against what is on npm now
```

The `@usetotalis` scope has to exist first. Create a free organization called `usetotalis` on npmjs.com.

## Keeping the demo alive

Run `pnpm testnet:maintain` daily while people are testing. It moves test prices back to mainnet's,
returns the reserves of finished payments to the sponsor and says how many practice wallets are left.
When it asks for more, run `pnpm testnet:setup`.

## Stopping payments

```bash
TOTALIS_SPONSOR=S... pnpm ops:pause testnet "Paused while we check something."
TOTALIS_SPONSOR=S... pnpm ops:pause testnet --resume
```

It takes effect on every server within seconds, without a deploy. The checkout shows the message.
Payments already sent still settle.

## The mainnet pilot

It is off, and nothing below should be done without deciding to risk real money.

1. Create a new mainnet account that only sponsors. Fund it with about 60 XLM. Never reuse a key.
2. Add to the checkout project, as sensitive variables:

   | Variable                         | Value                                                        |
   | -------------------------------- | ------------------------------------------------------------ |
   | `TOTALIS_MAINNET_SPONSOR_SECRET` | That account's key                                           |
   | `TOTALIS_PILOT_ACCOUNTS`         | Public addresses of each payer and merchant, comma separated |
   | `TOTALIS_PILOT_MAX`              | Optional. At most 5, which is also the default               |
   | `TOTALIS_MAINNET_PILOT`          | `on`. Set this last                                          |

3. Deploy, then open `/api/service?network=mainnet`. `closed` must be `null` and `pilot.maximum` the
   limit you expect.
4. Switch to Mainnet at the top of the app, request 1 USDC to a listed account and pay it from another.
5. To stop: `pnpm ops:pause mainnet "..."` with that account's key. Then remove `TOTALIS_MAINNET_PILOT`.

Only balance payments in Circle's USDC on Stellar are accepted. Credit and Base settlement stay off.

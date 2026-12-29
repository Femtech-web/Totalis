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

Version 0.2.0 is on npm. For the next one, raise `version` in `packages/checkout/package.json`, then:

```bash
pnpm sdk:check                                   # packs it and tests it in a new, separate project
cd packages/checkout
npm login
npm publish --access public
cd ../.. && pnpm sdk:check @usetotalis/checkout  # the same test against what is on npm now
```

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

## The mainnet pilot

This uses real money. It is for accounts you control or have invited, up to 5 USDC a payment.

**1. Prepare three separate accounts.**

| Account  | What it needs                                                                                                        |
| -------- | -------------------------------------------------------------------------------------------------------------------- |
| Sponsor  | 15 XLM. Create its key with `pnpm mainnet:key`, which prints only the address. Use it for nothing else               |
| Payer    | Something to pay with, such as 15 XLM. A wallet you control                                                          |
| Merchant | 3 XLM, and it must accept Circle's USDC. The Request payment page can add that with the wallet, once 3 XLM are there |

15 XLM covers about five payments at once. Each sets aside 1.5 XLM until its request expires, and the
server stops when 5 XLM are left.

**2. Add these to the checkout project** as sensitive variables, for Production only:

| Variable                         | Value                                                     |
| -------------------------------- | --------------------------------------------------------- |
| `TOTALIS_MAINNET_SPONSOR_SECRET` | The sponsor's key. The command below copies it, unseen    |
| `TOTALIS_PILOT_ACCOUNTS`         | The payer's and the merchant's addresses, comma separated |
| `TOTALIS_PILOT_MAX`              | Optional. At most 5, which is also the default            |
| `TOTALIS_MAINNET_PILOT`          | `on`. Add this last                                       |

```bash
# macOS. Copies the key without showing it. Paste it into Vercel, then copy something else.
node -p "JSON.parse(fs.readFileSync('.secrets/mainnet-sponsor.json')).sponsor" | tr -d '\n' | pbcopy
```

**3. Redeploy, then check.** This reads and calculates. It sends nothing:

```bash
pnpm mainnet:check <payer address> <merchant address>
```

Every line should say OK. It confirms the accounts, the trustline, the funds, the network fee and that
the live site has the pilot on with the limit you expect.

**4. Pay.** Switch to Mainnet at the top of the site. On Request payment, ask for 1 USDC to the merchant's
address. Open the link, connect the payer's wallet and read the amounts before you approve.

**5. Afterwards.** `pnpm ops:release mainnet` returns the 1.5 XLM of each expired request.

**To stop:** `pnpm ops:pause mainnet "Paused."`, then remove `TOTALIS_MAINNET_PILOT` and redeploy.

Only balance payments in Circle's USDC on Stellar are accepted. Credit, and payments to or from Base, stay
closed. So does the naira cash out, until the provider's minimum fits the pilot limit and the exchange
loses less than 3%.

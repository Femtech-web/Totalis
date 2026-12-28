# Deploying Totalis

Two Vercel projects from this repository. Both are Next.js, need Node 22 and have a `vercel.json` with
their build command. Turn on "Include source files outside of the Root Directory", which is the
default.

| Project    | Root Directory        | Variables                                                                                         |
| ---------- | --------------------- | ------------------------------------------------------------------------------------------------- |
| Checkout   | `apps/web`            | `TOTALIS_SPONSOR_SECRET`, `TOTALIS_FAUCET_SECRET`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SHOP_URL` |
| Storefront | `examples/storefront` | `TOTALIS_CHECKOUT_URL`                                                                            |

The two secrets are testnet keys. `pnpm testnet:setup` writes them to `apps/web/.env.local`. Add them in
Vercel's settings as sensitive variables. Never put mainnet keys here.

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

## Keeping the demo alive

Run `pnpm testnet:maintain` daily while people are testing. It moves test prices back to mainnet's and
says how many practice wallets are left. When it asks for more, run `pnpm testnet:setup`.

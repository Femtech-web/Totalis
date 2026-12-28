/**
 * Keeps the testnet demo usable: prices drift away from mainnet, and practice wallets slowly
 * drain the faucet. Safe to run at any time.
 *
 *   pnpm testnet:maintain
 */
import { Asset } from "@stellar/stellar-sdk";
import { toSdkAsset } from "@totalis/core";
import { balanceOf, ensureFunded, loadKeys, network } from "./accounts";
import { refreshMarket } from "./market";

/** What one practice wallet takes from the faucet, rounded up. */
const PER_WALLET = { XLM: 130, USDC: 12, EURC: 3 };

const keys = loadKeys();
const [, usdc, euro] = network.assets.map(({ id }) => id);
await refreshMarket(keys.maker, euro!, usdc!);

const [faucet, sponsor] = await Promise.all([
  ensureFunded(keys.faucet.publicKey()),
  ensureFunded(keys.sponsor.publicKey()),
]);
const wallets = Math.floor(
  Math.min(
    balanceOf(faucet, Asset.native()) / PER_WALLET.XLM,
    balanceOf(faucet, toSdkAsset(usdc!)) / PER_WALLET.USDC,
    balanceOf(faucet, toSdkAsset(euro!)) / PER_WALLET.EURC,
  ),
);
const fees = balanceOf(sponsor, Asset.native());
console.log(`The faucet can open about ${wallets} more practice wallets.`);
console.log(`The sponsor has ${fees.toFixed(0)} XLM left for network fees.`);
if (wallets < 50 || fees < 200) {
  console.log("Run `pnpm testnet:setup` to top both up.");
  process.exitCode = 1;
}

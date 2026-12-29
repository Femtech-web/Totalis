/**
 * Keeps the testnet demo usable: prices drift away from mainnet, and practice wallets slowly
 * drain the faucet. Safe to run at any time.
 *
 *   pnpm testnet:maintain
 */
import { Asset } from "@stellar/stellar-sdk";
import { BLEND_TESTNET_USDC, toSdkAsset } from "@totalis/core";
import { releaseSettledRequests } from "../ops/release";
import { balanceOf, ensureChannels, ensureFunded, loadKeys, network } from "./accounts";
import { refreshMarket } from "./market";

/** What one practice wallet takes from the faucet, rounded up. */
const PER_WALLET = { XLM: 130, USDC: 12, EURC: 3, TBILL: 20, SHARE: 3 };

const keys = loadKeys();
const usdc = network.circleUsdc;
const [euro, treasury, share] = ["EURC", "TBILL", "SHARE"].map(
  (wanted) => network.assets.find(({ code }) => code === wanted)!.id,
) as [string, string, string];
await refreshMarket(keys.maker, {
  usdc,
  euro,
  treasury,
  share,
  blendUsdc: BLEND_TESTNET_USDC,
});
await ensureChannels(keys.faucet);
const released = await releaseSettledRequests(network, keys.sponsor);
if (released) console.log(`Released ${released} settled requests.`);

const [faucet, sponsor] = await Promise.all([
  ensureFunded(keys.faucet.publicKey()),
  ensureFunded(keys.sponsor.publicKey()),
]);
const wallets = Math.floor(
  Math.min(
    balanceOf(faucet, Asset.native()) / PER_WALLET.XLM,
    balanceOf(faucet, toSdkAsset(usdc)) / PER_WALLET.USDC,
    balanceOf(faucet, toSdkAsset(euro)) / PER_WALLET.EURC,
    balanceOf(faucet, toSdkAsset(treasury)) / PER_WALLET.TBILL,
    balanceOf(faucet, toSdkAsset(share)) / PER_WALLET.SHARE,
  ),
);
const fees = balanceOf(sponsor, Asset.native());
console.log(`The faucet can open about ${wallets} more practice wallets.`);
console.log(`The sponsor has ${fees.toFixed(0)} XLM left for network fees.`);
if (wallets < 50 || fees < 200) {
  console.log("Run `pnpm testnet:setup` to top both up.");
  process.exitCode = 1;
}

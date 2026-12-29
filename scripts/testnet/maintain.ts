/**
 * Keeps the testnet demo usable: prices drift away from mainnet, and practice wallets slowly
 * drain the faucet. Safe to run at any time.
 *
 *   pnpm testnet:maintain
 */
import { Asset, Operation } from "@stellar/stellar-sdk";
import {
  BLEND_TESTNET_USDC,
  getJson,
  onceUntil,
  toSdkAsset,
  type HorizonAccount,
} from "@totalis/core";
import { balanceOf, ensureChannels, ensureFunded, loadKeys, network, send } from "./accounts";
import { refreshMarket } from "./market";

/** What one practice wallet takes from the faucet, rounded up. */
const PER_WALLET = { XLM: 130, USDC: 12, EURC: 3, TBILL: 20 };

const keys = loadKeys();
const usdc = network.circleUsdc;
const [euro, treasury] = ["EURC", "TBILL"].map(
  (wanted) => network.assets.find(({ code }) => code === wanted)!.id,
) as [string, string];
await refreshMarket(keys.maker, { usdc, euro, treasury, blendUsdc: BLEND_TESTNET_USDC });
await ensureChannels(keys.faucet);
await releaseSettledRequests();

/**
 * Each payment leaves an account behind that stops the request being paid twice. Once the request
 * has expired nothing can pay it any more, so the account is closed and its 1.5 XLM reserve
 * returns to the sponsor.
 */
async function releaseSettledRequests(): Promise<void> {
  const address = keys.sponsor.publicKey();
  const GRACE_SECONDS = 600;
  const PAGE = 100;
  let released = 0;
  let url: string | undefined = `${network.horizonUrl}/accounts?sponsor=${address}&limit=${PAGE}`;
  while (url) {
    const page: {
      _embedded: { records: HorizonAccount[] };
      _links: { next?: { href: string } };
    } = await getJson(url);
    const { records } = page._embedded;
    const over = records.filter(({ home_domain }) => {
      const until = onceUntil(home_domain);
      return until !== null && until + GRACE_SECONDS < Date.now() / 1000;
    });
    if (over.length) {
      await send(
        keys.sponsor,
        over.map(({ id }) => Operation.accountMerge({ source: id, destination: address })),
      );
    }
    released += over.length;
    url = records.length === PAGE ? page._links.next?.href : undefined;
  }
  if (released) console.log(`Released ${released} settled requests.`);
}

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
  ),
);
const fees = balanceOf(sponsor, Asset.native());
console.log(`The faucet can open about ${wallets} more practice wallets.`);
console.log(`The sponsor has ${fees.toFixed(0)} XLM left for network fees.`);
if (wallets < 50 || fees < 200) {
  console.log("Run `pnpm testnet:setup` to top both up.");
  process.exitCode = 1;
}

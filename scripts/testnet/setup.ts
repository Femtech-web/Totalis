import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {
  Asset,
  AuthClawbackEnabledFlag,
  AuthRequiredFlag,
  AuthRevocableFlag,
  FeeBumpTransaction,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { BLEND_TESTNET_USDC, submitClassic, toSdkAsset } from "@totalis/core";
import {
  balanceOf,
  ensureChannels,
  ensureFunded,
  hasTrustline,
  loadKeys,
  network,
  ROLES,
  send,
} from "./accounts";
import { refreshMarket } from "./market";

const DEPLOYMENT = new URL("../../packages/core/src/deployments/testnet.json", import.meta.url);
const WEB_ENV = new URL("../../apps/web/.env.local", import.meta.url);
const BLEND_FAUCET = "https://ewqw4hx7oa.execute-api.us-east-1.amazonaws.com/getAssets";

const keys = loadKeys();
const usdc = toSdkAsset(network.circleUsdc);
const blendUsdc = toSdkAsset(BLEND_TESTNET_USDC);
const euro = new Asset("EURC", keys.issuer.publicKey());
const treasury = new Asset("TBILL", keys.issuer.publicKey());
const share = new Asset("SHARE", keys.shares.publicKey());
const investments = network.assets
  .filter(({ kind, issuer }) => kind === "tokenized-security" && issuer !== "Totalis testnet")
  .map(({ id }) => toSdkAsset(id));

async function requestGrant(address: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`${BLEND_FAUCET}?userId=${address}`);
      if (response.ok) return (await response.text()).replaceAll('"', "");
      throw new Error(`Blend's faucet answered ${response.status}`);
    } catch (error) {
      if (attempt === 4) throw error;
    }
  }
}

/**
 * Collects Blend's own test USDC from its public faucet. Every grant is sent by the same Blend account, so
 * grants are taken one at a time: two in flight would compete for one sequence number.
 */
async function collectBlendUsdc(recipients: string[]): Promise<void> {
  const helpers = recipients.map(() => Keypair.random());
  await Promise.all(helpers.map((helper) => ensureFunded(helper.publicKey())));
  for (const helper of helpers) await takeGrant(helper);
  await Promise.all(
    helpers.map((helper, index) =>
      send(helper, [
        Operation.payment({ destination: recipients[index]!, asset: blendUsdc, amount: "1000" }),
        Operation.payment({
          destination: recipients[index]!,
          asset: Asset.native(),
          amount: "9900",
        }),
      ]),
    ),
  );
}

async function takeGrant(helper: Keypair): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const grant = TransactionBuilder.fromXDR(
      await requestGrant(helper.publicKey()),
      Networks.TESTNET,
    );
    if (grant instanceof FeeBumpTransaction) throw new Error("Unexpected faucet transaction");
    const safe = grant.operations.every(
      (operation) =>
        (operation.type === "changeTrust" && operation.source === helper.publicKey()) ||
        (operation.type === "payment" && operation.source === blendUsdc.getIssuer()),
    );
    if (!safe) throw new Error("The faucet asked for something other than trustlines and grants");
    grant.sign(helper);
    try {
      await submitClassic(network, grant, Math.floor(Date.now() / 1000));
      return;
    } catch (error) {
      if (attempt === 5) throw error;
    }
  }
}

const funded = await Promise.all(ROLES.map((role) => ensureFunded(keys[role].publicKey())));
const accounts = Object.fromEntries(ROLES.map((role, index) => [role, funded[index]!]));

for (const role of ["maker", "faucet", "merchant"] as const) {
  const missing = [usdc, blendUsdc, euro, treasury, share, ...investments].filter(
    (asset) => !hasTrustline(accounts[role]!, asset),
  );
  if (missing.length)
    await send(
      keys[role],
      missing.map((asset) => Operation.changeTrust({ asset })),
    );
}

/**
 * The share fund behaves like the genuine ones: its issuer approves every holder and can take the
 * token back. The faucet may sign those approvals and nothing else, so it can never issue shares.
 */
await send(keys.shares, [
  Operation.setOptions({
    setFlags: (AuthRequiredFlag | AuthRevocableFlag | AuthClawbackEnabledFlag) as never,
    masterWeight: 2,
    lowThreshold: 1,
    medThreshold: 2,
    highThreshold: 2,
    signer: { ed25519PublicKey: keys.faucet.publicKey(), weight: 1 },
  }),
]);
await send(
  keys.shares,
  (["maker", "faucet"] as const).map((role) =>
    Operation.setTrustLineFlags({
      trustor: keys[role].publicKey(),
      asset: share,
      flags: { authorized: true },
    }),
  ),
);

/** Each grant brings 1,000 USDC and 9,900 XLM, enough for about 75 practice wallets. */
const recipients: string[] = [];
const { maker, faucet } = keys;
for (let held = balanceOf(accounts.maker!, blendUsdc); held < 2_000; held += 1_000) {
  recipients.push(maker.publicKey());
}
for (let held = balanceOf(accounts.faucet!, Asset.native()); held < 40_000; held += 9_900) {
  recipients.push(faucet.publicKey());
}
if (recipients.length) await collectBlendUsdc(recipients);

/** Circle's test USDC is bought with test XLM on the public market, like anyone else would. */
await Promise.all(
  (["maker", "faucet"] as const)
    .filter((role) => balanceOf(accounts[role]!, usdc) < 1_500)
    .map((role) =>
      send(keys[role], [
        Operation.pathPaymentStrictReceive({
          sendAsset: Asset.native(),
          sendMax: "4000",
          destination: keys[role].publicKey(),
          destAsset: usdc,
          destAmount: "2500",
          path: [],
        }),
      ]),
    ),
);

const issue = (["maker", "faucet"] as const).flatMap((role) =>
  [euro, treasury]
    .filter((asset) => balanceOf(accounts[role]!, asset) < 1_000)
    .map((asset) =>
      Operation.payment({ destination: keys[role].publicKey(), asset, amount: "5000" }),
    ),
);
if (issue.length) await send(keys.issuer, issue);
const issueShares = (["maker", "faucet"] as const)
  .filter((role) => balanceOf(accounts[role]!, share) < 500)
  .map((role) =>
    Operation.payment({ destination: keys[role].publicKey(), asset: share, amount: "2000" }),
  );
if (issueShares.length) await send(keys.shares, issueShares);

const deployment = JSON.parse(readFileSync(DEPLOYMENT, "utf8")) as Record<string, string | null>;
writeFileSync(
  DEPLOYMENT,
  `${JSON.stringify(
    {
      ...deployment,
      testEuroIssuer: keys.issuer.publicKey(),
      testShareIssuer: keys.shares.publicKey(),
      merchant: keys.merchant.publicKey(),
      sponsor: keys.sponsor.publicKey(),
    },
    null,
    2,
  )}\n`,
);
const ours = ["TOTALIS_SPONSOR_SECRET", "TOTALIS_FAUCET_SECRET"];
const kept = (existsSync(WEB_ENV) ? readFileSync(WEB_ENV, "utf8") : "")
  .split("\n")
  .filter((line) => line.trim() && !ours.includes(line.split("=")[0]!));
writeFileSync(
  WEB_ENV,
  [
    `TOTALIS_SPONSOR_SECRET=${keys.sponsor.secret()}`,
    `TOTALIS_FAUCET_SECRET=${keys.faucet.secret()}`,
    ...kept,
    "",
  ].join("\n"),
  { mode: 0o600 },
);

await ensureChannels(keys.faucet);
await refreshMarket(keys.maker, {
  usdc: network.circleUsdc,
  euro: `EURC:${euro.getIssuer()}`,
  treasury: `TBILL:${treasury.getIssuer()}`,
  share: `SHARE:${share.getIssuer()}`,
  blendUsdc: BLEND_TESTNET_USDC,
});
for (const role of ROLES) console.log(role.padEnd(9), keys[role].publicKey());

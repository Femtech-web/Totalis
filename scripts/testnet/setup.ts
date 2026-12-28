import { readFileSync, writeFileSync } from "node:fs";
import {
  Asset,
  FeeBumpTransaction,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { submitClassic, toSdkAsset } from "@totalis/core";
import { balanceOf, ensureFunded, hasTrustline, loadKeys, network, ROLES, send } from "./accounts";
import { refreshMarket } from "./market";

const DEPLOYMENT = new URL("../../packages/core/src/deployments/testnet.json", import.meta.url);
const WEB_ENV = new URL("../../apps/web/.env.local", import.meta.url);
const BLEND_FAUCET = "https://ewqw4hx7oa.execute-api.us-east-1.amazonaws.com/getAssets";

const keys = loadKeys();
const usdc = toSdkAsset(network.assets[1]!.id);
const euro = new Asset("EURC", keys.issuer.publicKey());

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
 * Collects test USDC from Blend's public faucet. Every grant is sent by the same Blend account, so
 * grants are taken one at a time: two in flight would compete for one sequence number.
 */
async function collectTestUsdc(recipients: string[]): Promise<void> {
  const helpers = recipients.map(() => Keypair.random());
  await Promise.all(helpers.map((helper) => ensureFunded(helper.publicKey())));
  for (const helper of helpers) await takeGrant(helper);
  await Promise.all(
    helpers.map((helper, index) =>
      send(helper, [
        Operation.payment({ destination: recipients[index]!, asset: usdc, amount: "1000" }),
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
        (operation.type === "payment" && operation.source === usdc.getIssuer()),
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
  const missing = [usdc, euro].filter((asset) => !hasTrustline(accounts[role]!, asset));
  if (missing.length)
    await send(
      keys[role],
      missing.map((asset) => Operation.changeTrust({ asset })),
    );
}

/** Each grant brings 1,000 USDC and 9,900 XLM, enough for about 75 practice wallets. */
const recipients: string[] = [];
const { maker, faucet } = keys;
for (let held = balanceOf(accounts.maker!, usdc); held < 2_000; held += 1_000) {
  recipients.push(maker.publicKey());
}
for (let held = balanceOf(accounts.faucet!, Asset.native()); held < 40_000; held += 9_900) {
  recipients.push(faucet.publicKey());
}
if (recipients.length) await collectTestUsdc(recipients);

const issue = (["maker", "faucet"] as const)
  .filter((role) => balanceOf(accounts[role]!, euro) < 1_000)
  .map((role) =>
    Operation.payment({ destination: keys[role].publicKey(), asset: euro, amount: "5000" }),
  );
if (issue.length) await send(keys.issuer, issue);

const deployment = JSON.parse(readFileSync(DEPLOYMENT, "utf8")) as Record<string, string | null>;
writeFileSync(
  DEPLOYMENT,
  `${JSON.stringify(
    {
      ...deployment,
      testEuroIssuer: keys.issuer.publicKey(),
      merchant: keys.merchant.publicKey(),
      sponsor: keys.sponsor.publicKey(),
    },
    null,
    2,
  )}\n`,
);
writeFileSync(
  WEB_ENV,
  [
    `TOTALIS_SPONSOR_SECRET=${keys.sponsor.secret()}`,
    `TOTALIS_FAUCET_SECRET=${keys.faucet.secret()}`,
    "",
  ].join("\n"),
  { mode: 0o600 },
);

await refreshMarket(keys.maker, `EURC:${euro.getIssuer()}`, network.assets[1]!.id);
for (const role of ROLES) console.log(role.padEnd(9), keys[role].publicKey());

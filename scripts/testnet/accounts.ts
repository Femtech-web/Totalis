import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  Asset,
  BASE_FEE,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { loadAccount, NETWORKS, submitClassic, type HorizonAccount } from "@totalis/core";
import { Account } from "@stellar/stellar-sdk";
import { faucetChannels } from "../../apps/web/server/demo-wallet";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SECRETS = resolve(root, ".secrets/testnet.json");
export const network = NETWORKS.testnet;

export const ROLES = ["issuer", "shares", "maker", "faucet", "sponsor", "merchant"] as const;
export type Role = (typeof ROLES)[number];

/** Testnet-only keys, generated locally into an ignored file. */
export function loadKeys(): Record<Role, Keypair> {
  const saved: Partial<Record<Role, string>> = existsSync(SECRETS)
    ? (JSON.parse(readFileSync(SECRETS, "utf8")) as Partial<Record<Role, string>>)
    : {};
  const keys = Object.fromEntries(
    ROLES.map((role) => [role, saved[role] ? Keypair.fromSecret(saved[role]) : Keypair.random()]),
  ) as Record<Role, Keypair>;
  mkdirSync(dirname(SECRETS), { recursive: true });
  writeFileSync(
    SECRETS,
    JSON.stringify(Object.fromEntries(ROLES.map((role) => [role, keys[role].secret()])), null, 2),
    { mode: 0o600 },
  );
  return keys;
}

export async function ensureFunded(address: string): Promise<HorizonAccount> {
  const existing = await loadAccount(network, address);
  if (existing) return existing;
  const response = await fetch(`https://friendbot.stellar.org/?addr=${address}`);
  if (!response.ok) throw new Error(`Friendbot could not fund ${address}: ${response.status}`);
  const created = await loadAccount(network, address);
  if (!created) throw new Error(`Friendbot funded ${address}, but the account is not visible yet`);
  return created;
}

export async function send(
  source: Keypair,
  operations: xdr.Operation[],
  signers: Keypair[] = [],
): Promise<string> {
  const account = await loadAccount(network, source.publicKey());
  if (!account) throw new Error(`${source.publicKey()} is not funded`);
  const deadline = Math.floor(Date.now() / 1000) + 60;
  const builder = new TransactionBuilder(new Account(source.publicKey(), account.sequence), {
    fee: String(Number(BASE_FEE) * 100),
    networkPassphrase: Networks.TESTNET,
    timebounds: { minTime: 0, maxTime: deadline },
  });
  for (const operation of operations) builder.addOperation(operation);
  const transaction = builder.build();
  transaction.sign(source, ...signers);
  return (await submitClassic(network, transaction, deadline)).hash;
}

/** Opens the faucet's helper accounts, so several visitors can be served in the same ledger. */
export async function ensureChannels(faucet: Keypair): Promise<void> {
  const channels = faucetChannels(faucet).map((key) => key.publicKey());
  const existing = await Promise.all(channels.map((address) => loadAccount(network, address)));
  const missing = channels.filter((_, index) => !existing[index]);
  if (!missing.length) return;
  await send(
    faucet,
    missing.map((destination) => Operation.createAccount({ destination, startingBalance: "20" })),
  );
  console.log(`Opened ${missing.length} faucet channels.`);
}

export function balanceOf(account: HorizonAccount, asset: Asset): number {
  const line = account.balances.find((balance) =>
    asset.isNative()
      ? balance.asset_type === "native"
      : balance.asset_code === asset.getCode() && balance.asset_issuer === asset.getIssuer(),
  );
  return Number(line?.balance ?? 0);
}

export function hasTrustline(account: HorizonAccount, asset: Asset): boolean {
  return account.balances.some(
    (balance) =>
      balance.asset_code === asset.getCode() && balance.asset_issuer === asset.getIssuer(),
  );
}

export { Operation };

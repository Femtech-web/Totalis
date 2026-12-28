import {
  Account,
  Claimant,
  Keypair,
  Operation,
  TransactionBuilder,
  type Transaction,
} from "@stellar/stellar-sdk";
import { loadAccount, toSdkAsset, type NetworkConfig } from "@totalis/core";

/**
 * Three starting positions, each unable to pay a 10 USDC invoice from its USDC alone.
 * XLM amounts include the reserve the network locks.
 */
export const DEMO_PROFILES = {
  split: { usdc: "4", euro: "3", xlm: "38.5", unclaimed: null },
  invest: { usdc: "4", euro: null, xlm: "122", unclaimed: null },
  unclaimed: { usdc: "4", euro: null, xlm: "3", unclaimed: "8" },
} as const;

export type DemoProfile = keyof typeof DEMO_PROFILES;

export function isDemoProfile(value: unknown): value is DemoProfile {
  return typeof value === "string" && Object.hasOwn(DEMO_PROFILES, value);
}

/**
 * One transaction that opens and stocks a practice account. The visitor's browser holds the key,
 * so the result still needs its signature before the network accepts it.
 */
export async function buildDemoGrant(
  network: NetworkConfig,
  faucet: Keypair,
  address: string,
  profile: DemoProfile,
): Promise<Transaction> {
  if (network.name !== "testnet") throw new Error("Practice wallets exist only on testnet");
  const source = await loadAccount(network, faucet.publicKey());
  if (!source) throw new Error("The practice faucet is not funded");
  const usdc = toSdkAsset(network.assets[1]!.id);
  const euro = toSdkAsset(network.assets[2]!.id);
  const grant = DEMO_PROFILES[profile];

  const builder = new TransactionBuilder(new Account(faucet.publicKey(), source.sequence), {
    fee: "10000",
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime: Math.floor(Date.now() / 1000) + 60 },
  })
    .addOperation(Operation.createAccount({ destination: address, startingBalance: grant.xlm }))
    .addOperation(Operation.changeTrust({ asset: usdc, source: address }))
    .addOperation(Operation.payment({ destination: address, asset: usdc, amount: grant.usdc }));
  if (grant.euro) {
    builder
      .addOperation(Operation.changeTrust({ asset: euro, source: address }))
      .addOperation(Operation.payment({ destination: address, asset: euro, amount: grant.euro }));
  }
  if (grant.unclaimed) {
    builder.addOperation(
      Operation.createClaimableBalance({
        asset: usdc,
        amount: grant.unclaimed,
        claimants: [new Claimant(address)],
      }),
    );
  }
  const transaction = builder.build();
  transaction.sign(faucet);
  return transaction;
}

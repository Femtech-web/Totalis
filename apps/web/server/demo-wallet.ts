import { createHash, randomInt } from "node:crypto";
import {
  Account,
  Claimant,
  Keypair,
  Operation,
  TransactionBuilder,
  type Transaction,
} from "@stellar/stellar-sdk";
import {
  BASE_RESERVE,
  BLEND_TESTNET_USDC,
  candidatePaths,
  cheapestRoute,
  loadAccount,
  loadMarket,
  NATIVE,
  parseAmount,
  toDecimal,
  toSdkAsset,
  withSlippage,
  type NetworkConfig,
} from "@totalis/core";

/** Starting positions, each unable to pay a 10 USDC invoice from its USDC alone. */
export const DEMO_PROFILES = {
  split: { usdc: "4", euro: "3", xlmWorth: "4" },
  credit: { blendUsdc: "4", xlm: "122" },
  unclaimed: { usdc: "4", xlm: "3", unclaimed: "8" },
  investment: { usdc: "4", treasury: "20", xlm: "3" },
  shares: { usdc: "4", shares: "3", xlm: "3" },
  shop: { usdc: "10", xlm: "3" },
  treasury: { usdc: "8", tesouro: "5", xlm: "3" },
} as const satisfies Record<string, Grant>;

interface Grant {
  usdc?: string;
  euro?: string;
  blendUsdc?: string;
  /** Our own stand-in investment. */
  treasury?: string;
  /** Our own stand-in share fund. Its issuer approves each holder. */
  shares?: string;
  /** Etherfuse's own sandbox token. Too scarce on testnet to offer visitors. */
  tesouro?: string;
  unclaimed?: string;
  xlm?: string;
  /** XLM worth this much USDC at the live testnet price, on top of what the network locks. */
  xlmWorth?: string;
}

export type DemoProfile = keyof typeof DEMO_PROFILES;

export function isDemoProfile(value: unknown): value is DemoProfile {
  return typeof value === "string" && Object.hasOwn(DEMO_PROFILES, value);
}

const CHANNELS = 12;

/**
 * Stellar takes one transaction per account and ledger in sequence, so a single faucet would serve
 * one visitor at a time. These accounts only lend their sequence numbers. The faucet still pays.
 */
export const faucetChannels = (faucet: Keypair): Keypair[] =>
  Array.from({ length: CHANNELS }, (_, index) =>
    Keypair.fromRawEd25519Seed(
      createHash("sha256")
        .update(`totalis:channel:${index}:`)
        .update(faucet.rawSecretKey())
        .digest(),
    ),
  );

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
  const channels = faucetChannels(faucet);
  const channel = channels[randomInt(channels.length)]!;
  const source = await loadAccount(network, channel.publicKey());
  if (!source) throw new Error("The practice faucet is not set up");
  const from = faucet.publicKey();
  const grant: Grant = DEMO_PROFILES[profile];
  const usdc = network.circleUsdc;
  const asset = (wanted: string) => network.assets.find(({ code }) => code === wanted)!.id;
  const lines = [
    [usdc, grant.usdc],
    [asset("EURC"), grant.euro],
    [BLEND_TESTNET_USDC, grant.blendUsdc],
    [asset("TBILL"), grant.treasury],
    [asset("SHARE"), grant.shares],
    [asset("TESOURO"), grant.tesouro],
  ].flatMap(([id, amount]) => (id && amount ? [{ asset: toSdkAsset(id), amount }] : []));
  const startingBalance = grant.xlm ?? (await xlmFor(network, grant.xlmWorth!, lines.length));

  const builder = new TransactionBuilder(new Account(channel.publicKey(), source.sequence), {
    fee: "10000",
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime: Math.floor(Date.now() / 1000) + 30 },
  }).addOperation(Operation.createAccount({ destination: address, startingBalance, source: from }));
  for (const { asset, amount } of lines) {
    builder.addOperation(Operation.changeTrust({ asset, source: address }));
    if (asset.getCode() === "SHARE") {
      builder.addOperation(
        Operation.setTrustLineFlags({
          trustor: address,
          asset,
          flags: { authorized: true },
          source: asset.getIssuer(),
        }),
      );
    }
    builder.addOperation(Operation.payment({ destination: address, asset, amount, source: from }));
  }
  if (grant.unclaimed) {
    builder.addOperation(
      Operation.createClaimableBalance({
        asset: toSdkAsset(usdc),
        amount: grant.unclaimed,
        claimants: [new Claimant(address)],
        source: from,
      }),
    );
  }
  const transaction = builder.build();
  transaction.sign(channel, faucet);
  return transaction;
}

async function xlmFor(network: NetworkConfig, worth: string, trustlines: number): Promise<string> {
  const usdc = network.circleUsdc;
  const market = await loadMarket(network, [NATIVE], usdc);
  const route = cheapestRoute(market, candidatePaths(NATIVE, usdc, []), parseAmount(worth));
  if (!route) throw new Error("The testnet market has no XLM price right now");
  const reserve = BASE_RESERVE * BigInt(2 + trustlines);
  return toDecimal(reserve + withSlippage(route.cost, 120n));
}

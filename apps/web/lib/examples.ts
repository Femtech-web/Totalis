import {
  BASE_RESERVE,
  NATIVE,
  NETWORKS,
  parseAmount,
  type NetworkName,
  type Wallet,
} from "@totalis/core";

/** Made-up balances. What they are worth is read from the real market when they are used. */
const BALANCES: Record<NetworkName, Record<string, string>> = {
  mainnet: { USDC: "4", XLM: "60", EURC: "2", USTRY: "8", SPXU: "3" },
  testnet: { USDC: "4", XLM: "3", EURC: "1", TBILL: "20" },
};

/** A wallet nobody owns, so the page is useful without one. It cannot pay for anything. */
export function exampleWallet(name: NetworkName): Wallet {
  const { assets } = NETWORKS[name];
  const entries = Object.entries(BALANCES[name]);
  const reserved = BASE_RESERVE * BigInt(1 + entries.length);
  return {
    payer: { address: "", sequence: "0" },
    claimables: [],
    unlisted: 0,
    holdings: entries.map(([code, amount]) => {
      const asset = assets.find((item) => item.code === code)!;
      const native = asset.id === NATIVE;
      return {
        asset,
        spendable: parseAmount(amount),
        balance: parseAmount(amount) + (native ? reserved : 0n),
        reserved: native ? reserved : 0n,
        committed: 0n,
        authorized: true,
      };
    }),
  };
}

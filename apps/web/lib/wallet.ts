import { Keypair, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { NETWORKS, submitClassic, TotalisError, type NetworkConfig } from "@totalis/core";
import { postJson } from "./api";

export interface ConnectedWallet {
  address: string;
  /** Practice wallets are disposable testnet accounts whose key never leaves this browser tab. */
  practice: boolean;
  sign(envelope: string): Promise<string>;
  disconnect(): Promise<void>;
}

export type PracticeProfile = "split" | "credit" | "unclaimed" | "investment" | "shares" | "shop";

export async function connectWallet(network: NetworkConfig): Promise<ConnectedWallet> {
  const [{ StellarWalletsKit }, { Networks }, ...modules] = await Promise.all([
    import("@creit.tech/stellar-wallets-kit"),
    import("@creit.tech/stellar-wallets-kit/types"),
    import("@creit.tech/stellar-wallets-kit/modules/varial").then((m) => new m.VarialModule()),
    import("@creit.tech/stellar-wallets-kit/modules/lobstr").then((m) => new m.LobstrModule()),
    import("@creit.tech/stellar-wallets-kit/modules/xbull").then((m) => new m.xBullModule()),
    import("@creit.tech/stellar-wallets-kit/modules/albedo").then((m) => new m.AlbedoModule()),
    import("@creit.tech/stellar-wallets-kit/modules/hana").then((m) => new m.HanaModule()),
    import("@creit.tech/stellar-wallets-kit/modules/rabet").then((m) => new m.RabetModule()),
  ]);
  StellarWalletsKit.init({
    modules,
    network: network.name === "mainnet" ? Networks.PUBLIC : Networks.TESTNET,
  });
  const { address } = await StellarWalletsKit.authModal();
  return {
    address,
    practice: false,
    sign: async (envelope) => {
      const { signedTxXdr } = await StellarWalletsKit.signTransaction(envelope, {
        networkPassphrase: network.passphrase,
        address,
      });
      return signedTxXdr;
    },
    disconnect: () => StellarWalletsKit.disconnect(),
  };
}

export const readTransaction = (network: NetworkConfig, envelope: string) =>
  TransactionBuilder.fromXDR(envelope, network.passphrase) as Transaction;

export async function openPracticeWallet(profile: PracticeProfile): Promise<ConnectedWallet> {
  const network = NETWORKS.testnet;
  const key = Keypair.random();
  for (let attempt = 1; ; attempt++) {
    const { transaction } = await postJson<{ transaction: string }>("/api/demo", {
      address: key.publicKey(),
      profile,
    });
    const grant = readTransaction(network, transaction);
    grant.sign(key);
    try {
      await submitClassic(network, grant, Number(grant.timeBounds!.maxTime));
      break;
    } catch (error) {
      // Two visitors can still draw the same faucet channel in the same few seconds.
      if (attempt === 4 || !(error instanceof TotalisError)) throw error;
    }
  }
  return {
    address: key.publicKey(),
    practice: true,
    sign: async (envelope) => {
      const transaction = TransactionBuilder.fromXDR(envelope, network.passphrase);
      transaction.sign(key);
      return transaction.toXDR();
    },
    disconnect: async () => undefined,
  };
}

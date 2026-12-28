import { Networks } from "@stellar/stellar-sdk";
import testnet from "./deployments/testnet.json" with { type: "json" };
import type { AssetId } from "./assets/asset";
import { MAINNET_ASSETS, TESTNET_ASSETS, type SupportedAsset } from "./assets/registry";

export type NetworkName = "testnet" | "mainnet";

export interface NetworkConfig {
  name: NetworkName;
  passphrase: string;
  horizonUrl: string;
  rpcUrl: string;
  explorerUrl: string;
  assets: readonly SupportedAsset[];
  /** Assets that carry most liquidity, used as intermediate hops. */
  hubs: readonly AssetId[];
  /** Payments are only built and submitted where this is true. Mainnet is quote-only. */
  payments: boolean;
  lendingPools: readonly { id: string; name: string }[];
  settlementContract: string | null;
}

const USDC_TESTNET = TESTNET_ASSETS[1]!.id;
const USDC_MAINNET = MAINNET_ASSETS[1]!.id;

export const NETWORKS: Record<NetworkName, NetworkConfig> = {
  testnet: {
    name: "testnet",
    passphrase: Networks.TESTNET,
    horizonUrl: "https://horizon-testnet.stellar.org",
    rpcUrl: "https://soroban-testnet.stellar.org",
    explorerUrl: "https://stellar.expert/explorer/testnet",
    assets: TESTNET_ASSETS,
    hubs: ["native", USDC_TESTNET],
    payments: true,
    lendingPools: [
      { id: "CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF", name: "Blend TestnetV2" },
    ],
    settlementContract: testnet.settlementContract,
  },
  mainnet: {
    name: "mainnet",
    passphrase: Networks.PUBLIC,
    horizonUrl: "https://horizon.stellar.org",
    rpcUrl: "https://mainnet.sorobanrpc.com",
    explorerUrl: "https://stellar.expert/explorer/public",
    assets: MAINNET_ASSETS,
    hubs: ["native", USDC_MAINNET],
    payments: false,
    lendingPools: [
      { id: "CAJJZSGMMM3PD7N33TAPHGBUGTB43OC73HVIK2L2G6BNGGGYOSSYBXBD", name: "Blend Fixed" },
    ],
    settlementContract: null,
  },
};

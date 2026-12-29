import { Networks } from "@stellar/stellar-sdk";
import testnet from "./deployments/testnet.json" with { type: "json" };
import type { AssetId } from "./assets/asset";
import { MAINNET_ASSETS, TESTNET_ASSETS, type SupportedAsset } from "./assets/registry";
import type { BridgeConfig } from "./remote/chain";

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
  /** The USDC that Circle itself issues here. The only kind Circle's bridge accepts. */
  circleUsdc: AssetId;
  bridge: BridgeConfig;
  /**
   * `open` accepts payments from anyone. `pilot` accepts them only from accounts the operator has
   * listed, under a per-payment cap, and only while the operator has switched the pilot on.
   */
  access: "open" | "pilot";
  lendingPools: readonly { id: string; name: string }[];
  settlementContract: string | null;
}

const USDC_TESTNET = TESTNET_ASSETS[1]!.id;
const USDC_MAINNET = MAINNET_ASSETS[1]!.id;

/** Addresses published by Circle: developers.circle.com/cctp/references/contract-addresses */
const BASE_SEPOLIA = {
  name: "Base Sepolia",
  chainId: 84_532,
  domain: 6,
  usdc: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  tokenMessenger: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
  messageTransmitter: "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275",
  rpcUrls: ["https://base-sepolia-rpc.publicnode.com", "https://sepolia.base.org"],
  explorerUrl: "https://sepolia.basescan.org",
} as const;
const BASE = {
  name: "Base",
  chainId: 8_453,
  domain: 6,
  usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  tokenMessenger: "0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d",
  messageTransmitter: "0x81D40F21F12A8F0E3252Bccb954D722d4c464B64",
  rpcUrls: ["https://base-rpc.publicnode.com", "https://mainnet.base.org"],
  explorerUrl: "https://basescan.org",
} as const;

export const NETWORKS: Record<NetworkName, NetworkConfig> = {
  testnet: {
    name: "testnet",
    passphrase: Networks.TESTNET,
    horizonUrl: "https://horizon-testnet.stellar.org",
    rpcUrl: "https://soroban-testnet.stellar.org",
    explorerUrl: "https://stellar.expert/explorer/testnet",
    assets: TESTNET_ASSETS,
    hubs: ["native", USDC_TESTNET],
    circleUsdc: USDC_TESTNET,
    bridge: {
      domain: 27,
      messenger: "CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP",
      forwarder: "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ",
      apiUrl: "https://iris-api-sandbox.circle.com",
      chains: [BASE_SEPOLIA],
    },
    access: "open",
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
    circleUsdc: USDC_MAINNET,
    bridge: {
      domain: 27,
      messenger: "CAE2G5Z77UP7GYPYGFOWFGW7C7J6I4YP2AFGSADRKQY62SYUFLPNFTXL",
      forwarder: "CBZL2IH7F6BIDAA3WBNXYKIXSATJGMSW7K5P5MJ6STX5RXN47TZJDF5T",
      apiUrl: "https://iris-api.circle.com",
      chains: [BASE],
    },
    access: "pilot",
    lendingPools: [
      { id: "CAJJZSGMMM3PD7N33TAPHGBUGTB43OC73HVIK2L2G6BNGGGYOSSYBXBD", name: "Blend Fixed" },
      { id: "CDMAVJPFXPADND3YRL4BSM3AKZWCTFMX27GLLXCML3PD62HEQS5FPVAI", name: "Blend Etherfuse" },
    ],
    settlementContract: null,
  },
};

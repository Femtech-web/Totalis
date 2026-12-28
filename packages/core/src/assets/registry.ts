import testnet from "../deployments/testnet.json" with { type: "json" };
import { NATIVE, type AssetId } from "./asset";

export type AssetKind = "currency" | "stablecoin" | "tokenized-security" | "token";

export interface SupportedAsset {
  id: AssetId;
  code: string;
  name: string;
  issuer: string;
  kind: AssetKind;
  /** Shown wherever the asset could be mistaken for something it is not. */
  note?: string;
}

/**
 * Assets are matched by issuer, never by code: thousands of Stellar assets reuse the code "USDC".
 * Listing an asset only makes it a candidate. Whether it can fund a payment is decided by the
 * account's authorization and by liquidity at the time of the quote.
 */
export const MAINNET_ASSETS: readonly SupportedAsset[] = [
  { id: NATIVE, code: "XLM", name: "Stellar Lumens", issuer: "Stellar", kind: "currency" },
  {
    id: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    code: "USDC",
    name: "USD Coin",
    issuer: "Circle",
    kind: "stablecoin",
  },
  {
    id: "EURC:GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2",
    code: "EURC",
    name: "Euro Coin",
    issuer: "Circle",
    kind: "stablecoin",
  },
  {
    id: "PYUSD:GDQE7IXJ4HUHV6RQHIUPRJSEZE4DRS5WY577O2FY6YQ5LVWZ7JZTU2V5",
    code: "PYUSD",
    name: "PayPal USD",
    issuer: "Paxos",
    kind: "stablecoin",
  },
  {
    id: "USTRY:GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC",
    code: "USTRY",
    name: "Etherfuse US Treasuries",
    issuer: "Etherfuse",
    kind: "tokenized-security",
  },
  {
    id: "CETES:GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC",
    code: "CETES",
    name: "Etherfuse Mexican Treasuries",
    issuer: "Etherfuse",
    kind: "tokenized-security",
  },
  {
    id: "TESOURO:GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC",
    code: "TESOURO",
    name: "Etherfuse Brazilian Treasuries",
    issuer: "Etherfuse",
    kind: "tokenized-security",
  },
  {
    id: "USDY:GAJMPX5NBOG6TQFPQGRABJEEB2YE7RFRLUKJDZAZGAD5GFX4J7TADAZ6",
    code: "USDY",
    name: "Ondo US Dollar Yield",
    issuer: "Ondo",
    kind: "tokenized-security",
  },
  {
    id: "BENJI:GBHNGLLIE3KWGKCHIKMHJ5HVZHYIK7WTBE4QF5PLAKL4CJGSEU7HZIW5",
    code: "BENJI",
    name: "Franklin OnChain U.S. Government Money Fund",
    issuer: "Franklin Templeton",
    kind: "tokenized-security",
  },
  {
    id: "AQUA:GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA",
    code: "AQUA",
    name: "Aquarius",
    issuer: "Aquarius",
    kind: "token",
  },
];

export const TESTNET_ASSETS: readonly SupportedAsset[] = [
  { id: NATIVE, code: "XLM", name: "Stellar Lumens", issuer: "Stellar testnet", kind: "currency" },
  {
    id: "USDC:GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56",
    code: "USDC",
    name: "USD Coin",
    issuer: "Blend testnet",
    kind: "stablecoin",
    note: "The test USDC that Blend's testnet pool lends. Not issued by Circle.",
  },
  {
    id: `EURC:${testnet.testEuroIssuer}`,
    code: "EURC",
    name: "Euro Coin",
    issuer: "Totalis testnet",
    kind: "stablecoin",
    note: "A stand-in euro issued by Totalis for testing. Not issued by Circle.",
  },
];

export function findAsset(
  assets: readonly SupportedAsset[],
  id: AssetId,
): SupportedAsset | undefined {
  return assets.find((asset) => asset.id === id);
}

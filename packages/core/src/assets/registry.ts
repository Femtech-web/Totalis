import testnet from "../deployments/testnet.json" with { type: "json" };
import { NATIVE, type AssetId } from "./asset";

export type AssetKind = "currency" | "stablecoin" | "tokenized-security" | "token";

export interface SupportedAsset {
  id: AssetId;
  code: string;
  name: string;
  issuer: string;
  kind: AssetKind;
  /** What holding it means, for assets whose name could suggest more. */
  represents?: string;
  /** The issuer decides who may hold it. */
  restricted?: string;
  /** Shown wherever the asset could be mistaken for something it is not. */
  note?: string;
}

/** Something its owner chose to hold. Sold only with their agreement, and only after the rest. */
export const isInvestment = ({ kind }: Pick<SupportedAsset, "kind">) =>
  kind === "tokenized-security";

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
    id: "NGNC:GASBV6W7GGED66MXEVC7YZHTWWYMSVYEY35USF2HJZBLABLYIFQGXZY6",
    code: "NGNC",
    name: "NGN Coin",
    issuer: "LINK",
    kind: "stablecoin",
    represents: "One Nigerian naira, redeemed by LINK to Nigerian bank accounts from 10,000 NGN.",
  },
  {
    id: "USTRY:GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC",
    code: "USTRY",
    name: "Etherfuse US Treasuries",
    issuer: "Etherfuse",
    kind: "tokenized-security",
    represents:
      "A token backed by US Treasury notes, issued by Etherfuse. You hold the token, not the bonds.",
  },
  {
    id: "CETES:GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC",
    code: "CETES",
    name: "Etherfuse Mexican Treasuries",
    issuer: "Etherfuse",
    kind: "tokenized-security",
    represents:
      "A token backed by Mexican government CETES, issued by Etherfuse. You hold the token, not the bonds.",
  },
  {
    id: "TESOURO:GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC",
    code: "TESOURO",
    name: "Etherfuse Brazilian Treasuries",
    issuer: "Etherfuse",
    kind: "tokenized-security",
    represents:
      "A token backed by Brazilian government bonds, issued by Etherfuse. You hold the token, not the bonds.",
  },
  {
    id: "GILTS:GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC",
    code: "GILTS",
    name: "Etherfuse UK Gilts",
    issuer: "Etherfuse",
    kind: "tokenized-security",
    represents:
      "A token backed by UK government gilts, issued by Etherfuse. You hold the token, not the bonds.",
  },
  {
    id: "EUROB:GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC",
    code: "EUROB",
    name: "Etherfuse Euro Bonds",
    issuer: "Etherfuse",
    kind: "tokenized-security",
    represents:
      "A token backed by EU government bonds, issued by Etherfuse. You hold the token, not the bonds.",
  },
  {
    id: "KTB:GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC",
    code: "KTB",
    name: "Etherfuse Korean Treasuries",
    issuer: "Etherfuse",
    kind: "tokenized-security",
    represents:
      "A token backed by Korean government bonds, issued by Etherfuse. You hold the token, not the bonds.",
  },
  {
    id: "USDY:GAJMPX5NBOG6TQFPQGRABJEEB2YE7RFRLUKJDZAZGAD5GFX4J7TADAZ6",
    code: "USDY",
    name: "Ondo US Dollar Yield",
    issuer: "Ondo",
    kind: "tokenized-security",
    represents: "A note issued by Ondo and secured by US Treasuries and bank deposits.",
    restricted: "Ondo does not offer it to US persons.",
  },
  {
    id: "BENJI:GBHNGLLIE3KWGKCHIKMHJ5HVZHYIK7WTBE4QF5PLAKL4CJGSEU7HZIW5",
    code: "BENJI",
    name: "Franklin OnChain U.S. Government Money Fund",
    issuer: "Franklin Templeton",
    kind: "tokenized-security",
    represents: "One share of a registered US money market fund.",
    restricted: "Franklin Templeton approves every holder. It is redeemed through them.",
  },
  {
    id: "SPXU:GDJBVX3QA5HJPBSAU5VIX2W6MC37NU4UFXPKEGK42SJCYN6AEQ4Z6COM",
    code: "SPXU",
    name: "WisdomTree 500 Digital Fund",
    issuer: "WisdomTree",
    kind: "tokenized-security",
    represents: "A share of a WisdomTree fund that follows large US companies.",
    restricted: "WisdomTree approves every holder. It is redeemed through them.",
  },
  {
    id: "TECH:GDSAW27GPR7EWKPTFDPGN2WWZYUHBFKVDBLOUUEKSNKHID4ZWUVOBF5R",
    code: "TECH",
    name: "WisdomTree Technology & Innovation 100 Digital Fund",
    issuer: "WisdomTree",
    kind: "tokenized-security",
    represents: "A share of a WisdomTree fund that follows 100 technology companies.",
    restricted: "WisdomTree approves every holder. It is redeemed through them.",
  },
  {
    id: "EQTY:GAKODZFS4MV36JGDTULJACWJKBJCO33CJTVTWSQFSUV7XLZJNXTDH6D6",
    code: "EQTY",
    name: "WisdomTree Siegel Global Equity Digital Fund",
    issuer: "WisdomTree",
    kind: "tokenized-security",
    represents:
      "A share of a WisdomTree fund that invests mostly in funds of shares from around the world.",
    restricted: "WisdomTree approves every holder. It is redeemed through them.",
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
    id: "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    code: "USDC",
    name: "USD Coin",
    issuer: "Circle testnet",
    kind: "stablecoin",
  },
  {
    id: `EURC:${testnet.testEuroIssuer}`,
    code: "EURC",
    name: "practice euro",
    issuer: "Totalis testnet",
    kind: "stablecoin",
    note: "A practice euro issued by Totalis for testing. Not issued by Circle.",
  },
  {
    id: "USDC:GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56",
    code: "USDC",
    name: "Blend test dollar",
    issuer: "Blend testnet",
    kind: "stablecoin",
    note: "The test USDC that Blend's testnet pool lends. Not issued by Circle.",
  },
  {
    id: `TBILL:${testnet.testEuroIssuer}`,
    code: "TBILL",
    name: "practice Treasury token",
    issuer: "Totalis testnet",
    kind: "tokenized-security",
    represents:
      "Practice money that behaves like a token backed by US Treasury notes, at the same price.",
    note: "A practice investment issued by Totalis for testing. Backed by nothing.",
  },
  {
    id: `SHARE:${testnet.testShareIssuer}`,
    code: "SHARE",
    name: "practice share fund",
    issuer: "Totalis testnet",
    kind: "tokenized-security",
    represents:
      "Practice money that behaves like a share of a fund that holds company shares. Its price is invented.",
    restricted: "Its issuer approves every holder, as real share funds do.",
    note: "A practice share issued by Totalis for testing. Backed by nothing.",
  },
  {
    id: "USTRY:GC3CW7EDYRTWQ635VDIGY6S4ZUF5L6TQ7AA4MWS7LEQDBLUSZXV7UPS4",
    code: "USTRY",
    name: "Etherfuse US Treasuries (sandbox)",
    issuer: "Etherfuse sandbox",
    kind: "tokenized-security",
    represents:
      "A token backed by US Treasury notes, issued by Etherfuse. You hold the token, not the bonds.",
    note: "Issued by Etherfuse's own sandbox. Test money, backed by nothing.",
  },
  {
    id: "CETES:GC3CW7EDYRTWQ635VDIGY6S4ZUF5L6TQ7AA4MWS7LEQDBLUSZXV7UPS4",
    code: "CETES",
    name: "Etherfuse Mexican Treasuries (sandbox)",
    issuer: "Etherfuse sandbox",
    kind: "tokenized-security",
    represents:
      "A token backed by Mexican government CETES, issued by Etherfuse. You hold the token, not the bonds.",
    note: "Issued by Etherfuse's own sandbox. Test money, backed by nothing.",
  },
  {
    id: "TESOURO:GC3CW7EDYRTWQ635VDIGY6S4ZUF5L6TQ7AA4MWS7LEQDBLUSZXV7UPS4",
    code: "TESOURO",
    name: "Etherfuse Brazilian Treasuries (sandbox)",
    issuer: "Etherfuse sandbox",
    kind: "tokenized-security",
    represents:
      "A token backed by Brazilian government bonds, issued by Etherfuse. You hold the token, not the bonds.",
    note: "Issued by Etherfuse's own sandbox. Test money, backed by nothing.",
  },
  {
    id: "GILTS:GC3CW7EDYRTWQ635VDIGY6S4ZUF5L6TQ7AA4MWS7LEQDBLUSZXV7UPS4",
    code: "GILTS",
    name: "Etherfuse UK Gilts (sandbox)",
    issuer: "Etherfuse sandbox",
    kind: "tokenized-security",
    represents:
      "A token backed by UK government gilts, issued by Etherfuse. You hold the token, not the bonds.",
    note: "Issued by Etherfuse's own sandbox. Test money, backed by nothing.",
  },
];

/** The test dollar Blend's testnet pool lends. Credit can only be demonstrated in it. */
export const BLEND_TESTNET_USDC = TESTNET_ASSETS[3]!.id;

export function findAsset(
  assets: readonly SupportedAsset[],
  id: AssetId,
): SupportedAsset | undefined {
  return assets.find((asset) => asset.id === id);
}

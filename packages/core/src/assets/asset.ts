import { Asset, StrKey } from "@stellar/stellar-sdk";
import { TotalisError } from "../errors";

/** Canonical asset identity: "native" or "CODE:ISSUER". A symbol alone never identifies an asset. */
export type AssetId = string;

export const NATIVE: AssetId = "native";

export function parseAssetId(id: string): AssetId {
  if (id === NATIVE) return NATIVE;
  const [code = "", issuer = "", ...rest] = id.split(":");
  if (rest.length || !/^[a-zA-Z0-9]{1,12}$/.test(code) || !StrKey.isValidEd25519PublicKey(issuer)) {
    throw new TotalisError("invalid_asset", `"${id}" is not a Stellar asset.`);
  }
  return `${code}:${issuer}`;
}

export function assetCode(id: AssetId): string {
  return id === NATIVE ? "XLM" : (id.split(":")[0] ?? id);
}

export function assetIssuer(id: AssetId): string | null {
  return id === NATIVE ? null : (id.split(":")[1] ?? null);
}

export function toSdkAsset(id: AssetId): Asset {
  if (id === NATIVE) return Asset.native();
  const [code = "", issuer = ""] = id.split(":");
  return new Asset(code, issuer);
}

export function fromHorizonAsset(record: {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
}): AssetId {
  return record.asset_type === NATIVE ? NATIVE : `${record.asset_code}:${record.asset_issuer}`;
}

export function horizonAssetQuery(side: "selling" | "buying", id: AssetId): string {
  if (id === NATIVE) return `${side}_asset_type=native`;
  const code = assetCode(id);
  const type = code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12";
  return `${side}_asset_type=${type}&${side}_asset_code=${code}&${side}_asset_issuer=${assetIssuer(id)}`;
}

import type { Asset } from "@stellar/stellar-sdk";
import type { AssetId } from "../assets/asset";

export function fromSdk(asset: Asset): AssetId {
  return asset.isNative() ? "native" : `${asset.getCode()}:${asset.getIssuer()}`;
}

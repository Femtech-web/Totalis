import type { SupportedAsset } from "@totalis/core";

/** Sold only with the customer's explicit agreement. */
export const isInvestment = ({ kind }: Pick<SupportedAsset, "kind">) =>
  kind === "tokenized-security";

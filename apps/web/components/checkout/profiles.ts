import { BLEND_TESTNET_USDC, type PaymentRequest } from "@totalis/core";
import type { PracticeProfile } from "@/lib/wallet";

export interface Profile {
  id: PracticeProfile;
  title: string;
  holdings: string;
  outcome: string;
}

export const PROFILES: readonly Profile[] = [
  {
    id: "split",
    title: "Money split across currencies",
    holdings: "4 USDC, about $4 of XLM and 3 EURC",
    outcome: "No single balance reaches 10 USDC. Together they do.",
  },
  {
    id: "credit",
    title: "XLM you would rather keep",
    holdings: "4 USDC and 120 XLM",
    outcome: "Sell some XLM, or keep it and borrow the missing 6 USDC against it.",
  },
  {
    id: "unclaimed",
    title: "Money waiting to be claimed",
    holdings: "4 USDC, plus 8 USDC sent but not yet claimed",
    outcome: "Claimed and spent with the same approval.",
  },
];

/** Blend's testnet pool lends its own test dollar, so that wallet only fits requests for it. */
export const profilesFor = (request: PaymentRequest) =>
  PROFILES.filter(({ id }) => (id === "credit") === (request.asset === BLEND_TESTNET_USDC));

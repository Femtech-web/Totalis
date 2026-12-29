export type TotalisErrorCode =
  | "invalid_amount"
  | "invalid_asset"
  | "invalid_request"
  | "request_expired"
  | "already_paid"
  | "account_not_found"
  | "merchant_cannot_receive"
  | "insufficient_value"
  | "credit_unavailable"
  | "quote_expired"
  | "price_moved"
  | "own_offer"
  | "rejected_transaction"
  | "sponsorship_denied"
  | "payments_paused"
  | "bridge_unavailable"
  | "payout_unavailable"
  | "network_unavailable";

export class TotalisError extends Error {
  constructor(
    readonly code: TotalisErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "TotalisError";
  }
}

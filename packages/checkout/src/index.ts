import {
  createRequest,
  decodeRequest,
  encodeRequest,
  findPayment,
  isExpired,
  NETWORKS,
  parseAmount,
  parseAssetId,
  requestId,
  toDecimal,
  TotalisError,
  verifyTransaction,
  type NetworkName,
  type PaymentReceipt,
  type PaymentRequest,
} from "@totalis/core";

export { TotalisError, type NetworkName, type PaymentReceipt, type PaymentRequest };

export interface TotalisOptions {
  /** Where the checkout is hosted, for example https://totalis.example */
  checkoutUrl: string;
  network: NetworkName;
  /** The Stellar account that receives every payment. */
  account: string;
  /** "native" or "CODE:ISSUER". */
  asset: string;
  /** Shown to the customer at checkout. */
  merchantName?: string;
}

export interface NewPayment {
  /** Decimal string, for example "24.50". Never a number: floats lose money. */
  amount: string;
  title: string;
  /** Your order number. */
  reference: string;
  expiresInSeconds?: number;
  /** Where to send the customer afterwards. Must be https. */
  returnUrl?: string;
}

export interface CreatedPayment {
  id: string;
  /** Everything the payment is about. Store it with your order. */
  token: string;
  /** Send the customer here, or open it with `openCheckout`. */
  url: string;
  expiresAt: number;
}

export interface Expectation {
  amount: string;
  reference: string;
  /** Speeds up the lookup when the checkout has reported it. Never trusted on its own. */
  hash?: string;
}

export type PaymentResult =
  | { status: "paid"; receipt: PaymentReceipt }
  | { status: "open" }
  | { status: "expired" };

/** Server-side client. Holds no secret and no state: every answer comes from Stellar. */
export class Totalis {
  constructor(private readonly options: TotalisOptions) {
    parseAssetId(options.asset);
  }

  createPayment(payment: NewPayment): CreatedPayment {
    const request = createRequest({
      network: this.options.network,
      to: this.options.account,
      asset: this.options.asset,
      ...(this.options.merchantName ? { merchantName: this.options.merchantName } : {}),
      ...payment,
    });
    const token = encodeRequest(request);
    return {
      id: requestId(request),
      token,
      url: `${this.options.checkoutUrl.replace(/\/$/, "")}/pay/${token}`,
      expiresAt: request.expiresAt,
    };
  }

  /**
   * Confirms on the ledger that this order was paid, exactly.
   *
   * `expected` must come from your own records. A token arriving from a browser proves nothing: a
   * customer could write their own with a lower amount. Anything that differs is refused.
   */
  async verifyPayment(token: string, expected: Expectation): Promise<PaymentResult> {
    const request = decodeRequest(token);
    const matches =
      request.network === this.options.network &&
      request.to === this.options.account &&
      request.asset === parseAssetId(this.options.asset) &&
      request.amount === toDecimal(parseAmount(expected.amount)) &&
      request.reference === expected.reference;
    if (!matches) {
      throw new TotalisError(
        "invalid_request",
        "This payment does not match the order it was presented for.",
      );
    }
    const network = NETWORKS[this.options.network];
    if (expected.hash) {
      const direct = await verifyTransaction(network, request, expected.hash);
      if (direct.status === "paid") return direct;
    }
    const found = await findPayment(network, request);
    if (found.status === "paid") return found;
    return { status: isExpired(request) ? "expired" : "open" };
  }
}

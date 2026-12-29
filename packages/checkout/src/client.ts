import {
  createRequest,
  decodeRequest,
  encodeRequest,
  findPayment,
  isExpired,
  isRemote,
  NETWORKS,
  parseAmount,
  parseAssetId,
  remoteAccount,
  requestId,
  toDecimal,
  TotalisError,
  trackRemotePayment,
  verifyTransaction,
  type NetworkConfig,
  type NetworkName,
  type PaymentReceipt,
  type RemoteReceipt,
} from "@totalis/core";

/** The checkout we host. Point `checkoutUrl` at your own copy if you run one. */
export const HOSTED_CHECKOUT = "https://totalis.femdev.site";

export interface TotalisOptions {
  /** "testnet" moves test money. "mainnet" is real money, and open to invited accounts only. */
  network: NetworkName;
  /**
   * The account that receives every payment: a Stellar address, or `baseAccount(network, "0x…")`
   * to be paid in USDC on Base.
   */
  account: string;
  /** "USDC" for Circle's own USDC on this network, "native" for XLM, or "CODE:ISSUER". */
  asset?: string;
  /** Shown to the customer at checkout. */
  merchantName?: string;
  /** Where the checkout is hosted. */
  checkoutUrl?: string;
}

export interface NewPayment {
  /** Decimal string, for example "24.50". Never a number: floats lose money. */
  amount: string;
  /** What the customer sees they are paying for. */
  title: string;
  /** Your order number. */
  reference: string;
  /** One day unless you say otherwise. At most 90 days. */
  expiresInSeconds?: number;
  /** Where to send the customer afterwards. Must be https. */
  returnUrl?: string;
}

export interface CreatedPayment {
  /** The same for everyone who computes it from the token. */
  id: string;
  /** Everything the payment is about. Store it with your order. */
  token: string;
  /** Send the customer here, or open it with `openCheckout`. */
  url: string;
  /** Unix seconds. */
  expiresAt: number;
}

export interface Expectation {
  amount: string;
  reference: string;
  /** Speeds up the lookup when the checkout has reported it. Never trusted on its own. */
  hash?: string;
}

export interface PaidPayment {
  status: "paid";
  /** The payment's id. Use it as the key when you fulfil the order. */
  id: string;
  /** The Stellar transaction that paid. */
  hash: string;
  /** A Stellar account, or `eip155:84532:0x…` for a customer who paid from Base. */
  payer: string;
  /** Exactly the amount you asked for. From Base it is never less, and can be a hair more. */
  received: string;
  paidAt: string;
  /** "Stellar", or the name of the other chain. */
  settledOn: string;
  /** False while the other chain could still reorganise. Always true on Stellar. */
  final: boolean;
  /** What each balance contributed, for a payment on Stellar. */
  receipt?: PaymentReceipt;
  /** Both transactions, for a payment on another chain. */
  delivery?: RemoteReceipt;
  /** Money someone sent for the same payment again. You owe it back to its `payer`. */
  duplicates: PaymentReceipt[];
}

export type PaymentResult =
  | PaidPayment
  /** The money has left the customer but has not reached you. Do not ship. Ask again. */
  | { status: "in_transit"; id: string; delivery: RemoteReceipt }
  | { status: "open"; id: string }
  | { status: "expired"; id: string };

/** An address on Base, in the form `account` expects. Throws if the address has a typing mistake. */
export function baseAccount(network: NetworkName, address: string): string {
  return remoteAccount(NETWORKS[network].bridge.chains[0]!, address);
}

function resolveAsset(network: NetworkConfig, asset: string): string {
  return asset === "USDC" ? network.circleUsdc : parseAssetId(asset);
}

/** Server-side client. Holds no secret and no state: every answer comes from the ledger. */
export class Totalis {
  private readonly network: NetworkConfig;
  private readonly asset: string;

  constructor(private readonly options: TotalisOptions) {
    const network = NETWORKS[options.network] as NetworkConfig | undefined;
    if (!network) throw new TotalisError("invalid_request", "Unknown network.");
    this.network = network;
    this.asset = resolveAsset(network, options.asset ?? "USDC");
    if (!options.account) {
      throw new TotalisError("invalid_request", "Set `account` to the account that gets paid.");
    }
  }

  createPayment(payment: NewPayment): CreatedPayment {
    const { merchantName, checkoutUrl = HOSTED_CHECKOUT } = this.options;
    const request = createRequest({
      network: this.network.name,
      to: this.options.account,
      asset: this.asset,
      ...(merchantName ? { merchantName } : {}),
      ...payment,
    });
    const token = encodeRequest(request);
    return {
      id: requestId(request),
      token,
      url: `${checkoutUrl.replace(/\/$/, "")}/pay/${token}`,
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
      request.network === this.network.name &&
      request.to === this.options.account &&
      request.asset === this.asset &&
      request.amount === toDecimal(parseAmount(expected.amount)) &&
      request.reference === expected.reference;
    if (!matches) {
      throw new TotalisError(
        "invalid_request",
        "This payment does not match the order it was presented for.",
      );
    }
    const id = requestId(request);
    const unpaid = { status: isExpired(request) ? "expired" : "open", id } as const;

    if (isRemote(request.to)) {
      const direct = expected.hash
        ? await trackRemotePayment(this.network, request, expected.hash)
        : null;
      const delivery = direct ?? (await trackRemotePayment(this.network, request));
      if (!delivery) return unpaid;
      const { destination } = delivery;
      if (!destination) return { status: "in_transit", id, delivery };
      return {
        status: "paid",
        id,
        hash: delivery.source.hash,
        payer: delivery.payer,
        received: request.amount,
        paidAt: destination.at,
        settledOn: this.network.bridge.chains[0]!.name,
        final: destination.final,
        delivery,
        duplicates: [],
      };
    }

    const direct = expected.hash
      ? await verifyTransaction(this.network, request, expected.hash)
      : null;
    const found = direct?.status === "paid" ? direct : await findPayment(this.network, request);
    if (found.status !== "paid") return unpaid;
    const { receipt, duplicates = [] } = found;
    return {
      status: "paid",
      id,
      hash: receipt.hash,
      payer: receipt.payer,
      received: receipt.received,
      paidAt: receipt.paidAt,
      settledOn: "Stellar",
      final: true,
      receipt,
      duplicates,
    };
  }
}

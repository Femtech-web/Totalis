import {
  Address,
  FeeBumpTransaction,
  TransactionBuilder,
  type Transaction,
} from "@stellar/stellar-sdk";
import { bytesToHex } from "@noble/hashes/utils";
import { parseAmount } from "../amounts";
import { fromSdk } from "./sdk-asset";
import { TotalisError } from "../errors";
import type { NetworkConfig } from "../network";
import { requestId, type PaymentRequest } from "../requests/request";
import { paymentArgument } from "../credit/build";

/** Classic: 0.001 XLM per operation. Contract calls also carry a resource fee. */
export const SPONSOR_MAX_CLASSIC_FEE = 200_000n;
export const SPONSOR_MAX_CONTRACT_FEE = 10_000_000n;
const MAX_OPERATIONS = 12;
const MAX_WINDOW_SECONDS = 600;

const deny = (reason: string): never => {
  throw new TotalisError("sponsorship_denied", reason);
};

/**
 * Accepts only a transaction that does one thing: pay this request, exactly, from its signer.
 * Used before relaying any payment and before our account agrees to pay its fee, so the sponsor
 * can never be used to fund unrelated activity.
 */
export function inspectPayment(
  network: NetworkConfig,
  request: PaymentRequest,
  envelope: string,
  now = Date.now(),
): Transaction {
  let parsed: Transaction | FeeBumpTransaction;
  try {
    parsed = TransactionBuilder.fromXDR(envelope, network.passphrase);
  } catch {
    return deny("The transaction could not be read.");
  }
  if (parsed instanceof FeeBumpTransaction) return deny("The payment is already wrapped.");
  const transaction = parsed;

  if (transaction.signatures.length === 0) deny("The payment is not signed.");
  const maxTime = Number(transaction.timeBounds?.maxTime ?? 0);
  if (!maxTime || maxTime > now / 1000 + MAX_WINDOW_SECONDS || maxTime > request.expiresAt) {
    deny("The payment does not expire soon enough.");
  }
  if (maxTime <= now / 1000) {
    throw new TotalisError("quote_expired", "This quote has expired. Refresh it to continue.");
  }
  const { operations } = transaction;
  if (operations.length === 0 || operations.length > MAX_OPERATIONS) deny("Unexpected operations.");
  if (operations.some(({ source }) => source && source !== transaction.source)) {
    deny("The payment acts on another account.");
  }

  const [only] = operations;
  if (operations.length === 1 && only!.type === "invokeHostFunction") {
    inspectSettlement(network, request, only!, transaction.source);
    return transaction;
  }

  const memo = transaction.memo;
  const memoHex = memo.type === "hash" ? bytesToHex(memo.value as Uint8Array) : "";
  if (memoHex !== requestId(request)) deny("The payment belongs to a different request.");

  let delivered = 0n;
  for (const operation of operations) {
    switch (operation.type) {
      case "payment":
        if (operation.destination !== request.to || fromSdk(operation.asset) !== request.asset) {
          deny("The payment pays someone else.");
        }
        delivered += parseAmount(operation.amount);
        break;
      case "pathPaymentStrictReceive":
        if (
          operation.destination !== request.to ||
          fromSdk(operation.destAsset) !== request.asset
        ) {
          deny("The payment pays someone else.");
        }
        delivered += parseAmount(operation.destAmount);
        break;
      case "claimClaimableBalance":
      case "changeTrust":
        break;
      default:
        deny("The payment contains an unrelated operation.");
    }
  }
  if (delivered !== parseAmount(request.amount)) deny("The payment is not the exact amount.");
  return transaction;
}

/** The contract call must carry this request's exact terms and be authorized only by its signer. */
function inspectSettlement(
  network: NetworkConfig,
  request: PaymentRequest,
  operation: Extract<Transaction["operations"][number], { type: "invokeHostFunction" }>,
  source: string,
): void {
  if (operation.func.type !== "hostFunctionTypeInvokeContract") {
    return deny("Unexpected contract call.");
  }
  const { contractAddress, functionName, args } = operation.func.invokeContract;
  const [payer, payment] = args;
  if (
    !network.settlementContract ||
    Address.fromScAddress(contractAddress).toString() !== network.settlementContract ||
    functionName.toString() !== "settle" ||
    !payer ||
    !payment
  ) {
    return deny("The payment calls an unknown contract.");
  }
  if (Address.fromScVal(payer).toString() !== source) deny("The payment acts on another account.");
  if (payment.toXDR("base64") !== paymentArgument(network, request).toXDR("base64")) {
    deny("The payment belongs to a different request.");
  }
  const delegated = (operation.auth ?? []).some(
    ({ credentials }) => credentials.type !== "sorobanCredentialsSourceAccount",
  );
  if (delegated) deny("The payment carries someone else's authorization.");
}

export function sponsorFee(transaction: Transaction): bigint {
  const contract = transaction.operations[0]?.type === "invokeHostFunction";
  const inner = BigInt(transaction.fee);
  const limit = contract ? SPONSOR_MAX_CONTRACT_FEE : SPONSOR_MAX_CLASSIC_FEE;
  if (inner > limit) deny("The network fee is above what can be sponsored.");
  return inner;
}

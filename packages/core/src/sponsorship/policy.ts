import {
  Address,
  FeeBumpTransaction,
  scValToNative,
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
import { ONCE_OPERATIONS, onceDomain, onceKey } from "../execution/once";
import { isRemote } from "../remote/chain";
import { MAX_DELIVERY_FEE, remotePaymentArgument } from "../remote/build";

/** Classic: 0.001 XLM per operation. Contract calls also carry a resource fee. */
export const SPONSOR_MAX_CLASSIC_FEE = 200_000n;
export const SPONSOR_MAX_CONTRACT_FEE = 10_000_000n;
const MAX_OPERATIONS = 16;
const MAX_WINDOW_SECONDS = 600;

const deny = (reason: string): never => {
  throw new TotalisError("sponsorship_denied", reason);
};

/**
 * Accepts only a transaction that does one thing: pay this request, exactly, from its signer.
 * Used before relaying any payment and before our account agrees to pay its fee.
 *
 * The sponsor also signs the transaction itself, to create the once-only account. That signature
 * would authorize anything in it done in the sponsor's name, so apart from that exact sequence
 * nothing may mention the sponsor at all.
 */
export function inspectPayment(
  network: NetworkConfig,
  request: PaymentRequest,
  envelope: string,
  { now = Date.now(), sponsor }: { now?: number; sponsor?: string } = {},
): Transaction {
  const transaction = readEnvelope(network, request, envelope, now);
  if (transaction.source === sponsor) deny("The payment acts on another account.");

  const [first] = transaction.operations;
  if (transaction.operations.length === 1 && first!.type === "invokeHostFunction") {
    requireOwnOperations(transaction, transaction.operations);
    if (isRemote(request.to)) inspectRemote(network, request, first!, transaction.source);
    else inspectSettlement(network, request, first!, transaction.source);
    return transaction;
  }
  if (isRemote(request.to)) deny("The payment does not reach the merchant's chain.");
  requireMemo(transaction, request);

  let operations = transaction.operations;
  if (sponsor) {
    inspectOnce(transaction, request, sponsor);
    operations = operations.slice(ONCE_OPERATIONS);
  }
  requireOwnOperations(transaction, operations);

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

/** The step before a payment to another chain: the payer converts into USDC they keep. */
export function inspectConversion(
  network: NetworkConfig,
  request: PaymentRequest,
  envelope: string,
  { now = Date.now(), sponsor }: { now?: number; sponsor?: string } = {},
): Transaction {
  const transaction = readEnvelope(network, request, envelope, now);
  if (!isRemote(request.to)) deny("This payment needs no separate conversion.");
  if (transaction.source === sponsor) deny("The payment acts on another account.");
  requireMemo(transaction, request);
  requireOwnOperations(transaction, transaction.operations);
  let converted = 0n;
  for (const operation of transaction.operations) {
    switch (operation.type) {
      case "pathPaymentStrictReceive":
        if (
          operation.destination !== transaction.source ||
          fromSdk(operation.destAsset) !== request.asset
        ) {
          deny("The conversion pays someone else.");
        }
        converted += parseAmount(operation.destAmount);
        break;
      case "claimClaimableBalance":
      case "changeTrust":
        break;
      default:
        deny("The conversion contains an unrelated operation.");
    }
  }
  if (converted > parseAmount(request.amount) + MAX_DELIVERY_FEE) {
    deny("The conversion is larger than the payment.");
  }
  return transaction;
}

function readEnvelope(
  network: NetworkConfig,
  request: PaymentRequest,
  envelope: string,
  now: number,
): Transaction {
  let transaction: Transaction | FeeBumpTransaction;
  try {
    transaction = TransactionBuilder.fromXDR(envelope, network.passphrase);
  } catch {
    return deny("The transaction could not be read.");
  }
  if (transaction instanceof FeeBumpTransaction) return deny("The payment is already wrapped.");
  if (transaction.signatures.length === 0) deny("The payment is not signed.");
  const maxTime = Number(transaction.timeBounds?.maxTime ?? 0);
  if (!maxTime || maxTime > now / 1000 + MAX_WINDOW_SECONDS || maxTime > request.expiresAt) {
    deny("The payment does not expire soon enough.");
  }
  if (maxTime <= now / 1000) {
    throw new TotalisError("quote_expired", "This quote has expired. Refresh it to continue.");
  }
  const count = transaction.operations.length;
  if (count === 0 || count > MAX_OPERATIONS) deny("Unexpected operations.");
  return transaction;
}

function requireOwnOperations(
  transaction: Transaction,
  operations: Transaction["operations"],
): void {
  if (operations.some(({ source }) => source && source !== transaction.source)) {
    deny("The payment acts on another account.");
  }
}

function requireMemo(transaction: Transaction, request: PaymentRequest): void {
  const { memo } = transaction;
  const memoHex = memo.type === "hash" ? bytesToHex(memo.value as Uint8Array) : "";
  if (memoHex !== requestId(request)) deny("The payment belongs to a different request.");
}

/** Every field is compared, including the ones that must be absent. */
function inspectOnce(transaction: Transaction, request: PaymentRequest, sponsor: string): void {
  const key = onceKey(request);
  const once = key.publicKey();
  const [begin, create, options, end] = transaction.operations;
  const exact =
    begin?.type === "beginSponsoringFutureReserves" &&
    begin.source === sponsor &&
    begin.sponsoredId === once &&
    create?.type === "createAccount" &&
    create.source === sponsor &&
    create.destination === once &&
    parseAmount(create.startingBalance) === 0n &&
    options?.type === "setOptions" &&
    options.source === once &&
    options.masterWeight === 0 &&
    options.homeDomain === onceDomain(request) &&
    options.inflationDest === undefined &&
    options.clearFlags === undefined &&
    options.setFlags === undefined &&
    options.lowThreshold === undefined &&
    options.medThreshold === undefined &&
    options.highThreshold === undefined &&
    options.signer !== undefined &&
    "ed25519PublicKey" in options.signer &&
    options.signer.ed25519PublicKey === sponsor &&
    options.signer.weight === 1 &&
    end?.type === "endSponsoringFutureReserves" &&
    end.source === once;
  if (!exact) deny("The payment is not protected against being made twice.");
  const hash = transaction.hash();
  if (!transaction.signatures.some((item) => key.verify(hash, Buffer.from(item.signature.value)))) {
    deny("The payment is not protected against being made twice.");
  }
}

function invocation(
  network: NetworkConfig,
  operation: Extract<Transaction["operations"][number], { type: "invokeHostFunction" }>,
  method: string,
) {
  if (operation.func.type !== "hostFunctionTypeInvokeContract") {
    return deny("Unexpected contract call.");
  }
  const { contractAddress, functionName, args } = operation.func.invokeContract;
  if (
    !network.settlementContract ||
    Address.fromScAddress(contractAddress).toString() !== network.settlementContract ||
    functionName.toString() !== method
  ) {
    return deny("The payment calls an unknown contract.");
  }
  const delegated = (operation.auth ?? []).some(
    ({ credentials }) => credentials.type !== "sorobanCredentialsSourceAccount",
  );
  if (delegated) deny("The payment carries someone else's authorization.");
  return args;
}

function inspectRemote(
  network: NetworkConfig,
  request: PaymentRequest,
  operation: Extract<Transaction["operations"][number], { type: "invokeHostFunction" }>,
  source: string,
): void {
  const [payer, payment, messenger, fee] = invocation(network, operation, "settle_remote");
  if (!payer || !payment || !messenger || !fee) return deny("Unexpected contract call.");
  if (Address.fromScVal(payer).toString() !== source) deny("The payment acts on another account.");
  if (payment.toXDR("base64") !== remotePaymentArgument(network, request).toXDR("base64")) {
    deny("The payment belongs to a different request.");
  }
  if (Address.fromScVal(messenger).toString() !== network.bridge.messenger) {
    deny("The payment uses an unknown bridge.");
  }
  if ((scValToNative(fee) as bigint) > MAX_DELIVERY_FEE) deny("The delivery fee is too high.");
}

/** The contract call must carry this request's exact terms and be authorized only by its signer. */
function inspectSettlement(
  network: NetworkConfig,
  request: PaymentRequest,
  operation: Extract<Transaction["operations"][number], { type: "invokeHostFunction" }>,
  source: string,
): void {
  const [payer, payment, , , once] = invocation(network, operation, "settle");
  if (!payer || !payment || !once) return deny("Unexpected contract call.");
  if (Address.fromScVal(payer).toString() !== source) deny("The payment acts on another account.");
  if (payment.toXDR("base64") !== paymentArgument(network, request).toXDR("base64")) {
    deny("The payment belongs to a different request.");
  }
  if (Address.fromScVal(once).toString() !== onceKey(request).publicKey()) {
    deny("The payment is not protected against being made twice.");
  }
}

export function sponsorFee(transaction: Transaction): bigint {
  const contract = transaction.operations[0]?.type === "invokeHostFunction";
  const inner = BigInt(transaction.fee);
  const limit = contract ? SPONSOR_MAX_CONTRACT_FEE : SPONSOR_MAX_CLASSIC_FEE;
  if (inner > limit) deny("The network fee is above what can be sponsored.");
  return inner;
}

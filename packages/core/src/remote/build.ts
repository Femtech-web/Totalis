import {
  Account,
  Address,
  Contract,
  Memo,
  nativeToScVal,
  Operation,
  rpc,
  TransactionBuilder,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import { mulDivCeil, parseAmount, toDecimal, type Stroops } from "../amounts";
import { toSdkAsset } from "../assets/asset";
import { explainSimulation, struct } from "../credit/build";
import { TotalisError } from "../errors";
import { MAX_FEE_PER_OPERATION, quoteDeadline, type Payer } from "../execution/build";
import { getJson } from "../http";
import type { NetworkConfig } from "../network";
import type { PaymentPlan } from "../planning/plan";
import { requestId, type PaymentRequest } from "../requests/request";
import { parseRemoteAccount } from "./chain";

/** CCTP carries USDC with six decimals, Stellar with seven. */
export const REMOTE_UNIT: Stroops = 10n;
export const MAX_DELIVERY_FEE: Stroops = 20_000_000n;
const ALLOWANCE_LEDGERS = 120;

/** What Circle charges to deliver the mint, in stroops, with room for a moving gas price. */
export async function loadDeliveryFee(
  network: NetworkConfig,
  request: PaymentRequest,
): Promise<Stroops> {
  const { chain } = parseRemoteAccount(network.bridge.chains, request.to);
  const tiers = await getJson<
    { finalityThreshold: number; minimumFee: number; forwardFee?: { high: number } }[]
  >(
    `${network.bridge.apiUrl}/v2/burn/USDC/fees/${network.bridge.domain}/${chain.domain}?forward=true`,
  );
  const standard = tiers.find(({ finalityThreshold }) => finalityThreshold === 2_000);
  if (!standard?.forwardFee || standard.minimumFee !== 0) {
    throw new TotalisError("bridge_unavailable", `Circle is not delivering to ${chain.name} now.`);
  }
  const fee = mulDivCeil(BigInt(Math.ceil(standard.forwardFee.high)), 110n, 100n) * REMOTE_UNIT;
  if (fee > MAX_DELIVERY_FEE) {
    throw new TotalisError("bridge_unavailable", `Delivery to ${chain.name} costs too much now.`);
  }
  return fee;
}

export function remotePaymentArgument(network: NetworkConfig, request: PaymentRequest): xdr.ScVal {
  const { chain, address } = parseRemoteAccount(network.bridge.chains, request.to);
  const recipient = Buffer.concat([Buffer.alloc(12), Buffer.from(address.slice(2), "hex")]);
  return struct({
    request_id: xdr.ScVal.scvBytes(Buffer.from(requestId(request), "hex")),
    domain: nativeToScVal(chain.domain, { type: "u32" }),
    recipient: xdr.ScVal.scvBytes(recipient),
    asset: new Address(toSdkAsset(request.asset).contractId(network.passphrase)).toScVal(),
    amount: nativeToScVal(parseAmount(request.amount), { type: "i128" }),
  });
}

/** The conversions a remote payment needs first. Null when the payer already holds the USDC. */
export function conversionLegs(plan: PaymentPlan) {
  const legs = plan.legs.filter(({ path }) => path.length > 1);
  return legs.length || plan.claims.length ? legs : null;
}

/**
 * First approval of a remote payment, only when something has to be converted. The USDC stays in
 * the payer's own account, so stopping after this step costs them nothing but the spread.
 */
export function buildConversion(
  network: NetworkConfig,
  request: PaymentRequest,
  plan: PaymentPlan,
  payer: Payer,
  { needsTrustline = false, deadline = quoteDeadline(request) } = {},
): Transaction {
  const builder = new TransactionBuilder(new Account(payer.address, payer.sequence), {
    fee: MAX_FEE_PER_OPERATION.toString(),
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime: deadline },
    memo: Memo.hash(requestId(request)),
  });
  const usdc = toSdkAsset(request.asset);
  const trustlines = new Set(needsTrustline ? [request.asset] : []);
  for (const claim of plan.claims) if (claim.needsTrustline) trustlines.add(claim.asset);
  for (const asset of trustlines) {
    builder.addOperation(Operation.changeTrust({ asset: toSdkAsset(asset) }));
  }
  for (const claim of plan.claims) {
    builder.addOperation(Operation.claimClaimableBalance({ balanceId: claim.id }));
  }
  for (const leg of plan.legs) {
    if (leg.path.length === 1) continue;
    builder.addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: toSdkAsset(leg.asset),
        sendMax: toDecimal(leg.limit),
        destination: payer.address,
        destAsset: usdc,
        destAmount: toDecimal(leg.delivers),
        path: leg.path.slice(1, -1).map(toSdkAsset),
      }),
    );
  }
  return builder.build();
}

/** The approval that pays: burns the USDC on Stellar so Circle mints it to the merchant. */
export async function buildRemotePayment(
  network: NetworkConfig,
  request: PaymentRequest,
  deliveryFee: Stroops,
  payer: Payer,
  deadline = quoteDeadline(request),
): Promise<Transaction> {
  if (!network.settlementContract) {
    throw new TotalisError("bridge_unavailable", "Payments to other chains are not enabled here.");
  }
  const server = new rpc.Server(network.rpcUrl);
  const { sequence } = await server.getLatestLedger();
  const transaction = new TransactionBuilder(new Account(payer.address, payer.sequence), {
    fee: "10000",
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime: deadline },
  })
    .addOperation(
      new Contract(network.settlementContract).call(
        "settle_remote",
        new Address(payer.address).toScVal(),
        remotePaymentArgument(network, request),
        new Address(network.bridge.messenger).toScVal(),
        nativeToScVal(deliveryFee, { type: "i128" }),
        nativeToScVal(sequence + ALLOWANCE_LEDGERS, { type: "u32" }),
        nativeToScVal(deadline, { type: "u64" }),
      ),
    )
    .build();
  const simulation = await server.simulateTransaction(transaction);
  if (rpc.Api.isSimulationError(simulation)) {
    const known = explainSimulation(simulation.error);
    if (known.code === "already_paid") throw known;
    throw new TotalisError(
      "bridge_unavailable",
      "Circle's bridge refused this payment. Nothing left your wallet in this step.",
      { cause: simulation.error },
    );
  }
  return rpc.assembleTransaction(transaction, simulation).build();
}

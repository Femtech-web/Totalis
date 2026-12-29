import {
  Account,
  Address,
  Contract,
  nativeToScVal,
  rpc,
  TransactionBuilder,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import { parseAmount } from "../amounts";
import { toSdkAsset } from "../assets/asset";
import { TotalisError } from "../errors";
import { quoteDeadline, type Payer } from "../execution/build";
import { onceKey } from "../execution/once";
import type { NetworkConfig } from "../network";
import { requestId, type PaymentRequest } from "../requests/request";
import type { CreditPlan } from "./plan";

const symbol = (value: string) => xdr.ScVal.scvSymbol(value);
const i128 = (value: bigint) => nativeToScVal(value, { type: "i128" });
const address = (value: string) => new Address(value).toScVal();

/** Soroban structs are maps with their keys in alphabetical order. */
export function struct(fields: Record<string, xdr.ScVal>): xdr.ScVal {
  return xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((key) => new xdr.ScMapEntry({ key: symbol(key), val: fields[key]! })),
  );
}

export function paymentArgument(
  network: Pick<NetworkConfig, "passphrase">,
  request: PaymentRequest,
): xdr.ScVal {
  return struct({
    request_id: xdr.ScVal.scvBytes(Buffer.from(requestId(request), "hex")),
    merchant: address(request.to),
    asset: address(toSdkAsset(request.asset).contractId(network.passphrase)),
    amount: i128(parseAmount(request.amount)),
  });
}

export function settleArguments(
  network: NetworkConfig,
  request: PaymentRequest,
  plan: CreditPlan,
  payer: string,
  deadline: number,
): xdr.ScVal[] {
  const collateral = plan.collateral
    ? [
        struct({
          asset: address(toSdkAsset(plan.collateral.asset).contractId(network.passphrase)),
          amount: i128(plan.collateral.amount),
        }),
      ]
    : [];
  return [
    address(payer),
    paymentArgument(network, request),
    i128(plan.fromBalance),
    struct({
      pool: address(plan.poolId),
      borrow: i128(plan.borrow),
      collateral: xdr.ScVal.scvVec(collateral),
    }),
    address(onceKey(request).publicKey()),
    nativeToScVal(deadline, { type: "u64" }),
  ];
}

/**
 * One contract call that spends the customer's balance and borrows the rest straight to the
 * merchant. Simulation runs first, so a loan the pool would refuse never reaches the wallet.
 */
export async function buildCreditPayment(
  network: NetworkConfig,
  request: PaymentRequest,
  plan: CreditPlan,
  payer: Payer,
  deadline = quoteDeadline(request),
): Promise<Transaction> {
  if (!network.settlementContract) {
    throw new TotalisError("credit_unavailable", "Credit is not available on this network.");
  }
  if (parseAmount(request.amount) !== plan.amount || plan.settlement !== request.asset) {
    throw new TotalisError("rejected_transaction", "The plan does not match the request.");
  }
  const server = new rpc.Server(network.rpcUrl);
  const transaction = new TransactionBuilder(new Account(payer.address, payer.sequence), {
    fee: "10000",
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime: deadline },
  })
    .addOperation(
      new Contract(network.settlementContract).call(
        "settle",
        ...settleArguments(network, request, plan, payer.address, deadline),
      ),
    )
    .build();

  const simulation = await server.simulateTransaction(transaction);
  if (rpc.Api.isSimulationError(simulation)) throw explainSimulation(simulation.error);
  return rpc.assembleTransaction(transaction, simulation).build();
}

export function explainSimulation(detail: string): TotalisError {
  // Our AlreadySettled. Blend uses 12xx, and the asset contract never raises 3 on a transfer.
  if (/Error\(Contract, #3\)/.test(detail)) {
    return new TotalisError("already_paid", "This request has already been paid.");
  }
  if (/Error\(Contract, #1205\)/.test(detail)) {
    return new TotalisError(
      "credit_unavailable",
      "The lending pool refused this loan because the collateral is too small.",
      { cause: detail },
    );
  }
  if (/Error\(Contract, #12\d\d\)/.test(detail)) {
    return new TotalisError(
      "credit_unavailable",
      "The lending pool refused this loan. Nothing was borrowed, locked or paid.",
      { cause: detail },
    );
  }
  return new TotalisError(
    "credit_unavailable",
    "This credit payment cannot go through right now. Nothing was borrowed, locked or paid.",
    { cause: detail },
  );
}

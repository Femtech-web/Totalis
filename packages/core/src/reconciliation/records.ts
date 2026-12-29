import {
  Account,
  Contract,
  rpc,
  scValToNative,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { onceKey } from "../execution/once";
import { getJson, HttpError } from "../http";
import type { NetworkConfig } from "../network";
import type { PaymentRequest } from "../requests/request";

const READER = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const MAX_PAGES = 5;

interface Page<T> {
  _embedded: { records: T[] };
  _links: { next?: { href: string } };
}

/** The transaction that created the request's once-only account, which is the one that paid it. */
export async function findOncePayment(
  network: Pick<NetworkConfig, "horizonUrl">,
  request: PaymentRequest,
): Promise<string | null> {
  try {
    const { _embedded } = await getJson<Page<{ transaction_hash: string }>>(
      `${network.horizonUrl}/accounts/${onceKey(request).publicKey()}/operations?order=asc&limit=1`,
    );
    return _embedded.records[0]?.transaction_hash ?? null;
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
}

/** Who the settlement contract recorded as having paid, or null. */
export async function readContractPayer(
  network: Pick<NetworkConfig, "rpcUrl" | "passphrase" | "settlementContract">,
  view: "receipt" | "departure",
  payment: xdr.ScVal,
): Promise<string | null> {
  if (!network.settlementContract) return null;
  const simulation = await new rpc.Server(network.rpcUrl).simulateTransaction(
    new TransactionBuilder(new Account(READER, "0"), {
      fee: "100",
      networkPassphrase: network.passphrase,
    })
      .addOperation(new Contract(network.settlementContract).call(view, payment))
      .setTimeout(30)
      .build(),
  );
  if (rpc.Api.isSimulationError(simulation) || !simulation.result) return null;
  const record = scValToNative(simulation.result.retval) as { payer: string } | null;
  return record?.payer ?? null;
}

export async function findPayerOperation<T>(
  network: Pick<NetworkConfig, "horizonUrl">,
  payer: string,
  matches: (operation: T) => boolean,
): Promise<T | null> {
  let url: string | undefined =
    `${network.horizonUrl}/accounts/${payer}/operations?order=desc&limit=100&join=transactions`;
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const result: Page<T> = await getJson(url);
    const found = result._embedded.records.find(matches);
    if (found) return found;
    url = result._embedded.records.length === 100 ? result._links.next?.href : undefined;
  }
  return null;
}

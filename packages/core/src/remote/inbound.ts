import { keccak_256 } from "@noble/hashes/sha3";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import {
  Account,
  Contract,
  rpc,
  TransactionBuilder,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import { parseAmount, type Stroops } from "../amounts";
import { TotalisError } from "../errors";
import type { Payer } from "../execution/build";
import { getJson, HttpError } from "../http";
import type { NetworkConfig } from "../network";
import { findPayment, type PaymentReceipt } from "../reconciliation/receipt";
import type { PaymentRequest } from "../requests/request";
import { evmCall, isRemote, type EvmAddress, type RemoteChain } from "./chain";
import {
  contractWord,
  evmWord,
  inboundHook,
  readArrival,
  readHook,
  readInbound,
  REMOTE_UNIT,
  type InboundTransfer,
} from "./message";

export type EvmHash = `0x${string}`;

export interface EvmCall {
  to: EvmAddress;
  data: `0x${string}`;
}

export interface InboundQuote {
  /** Everything that leaves the payer: the request plus the most Circle can keep. */
  burned: Stroops;
  fee: Stroops;
}

export interface InboundFunds {
  usdc: Stroops;
  /** What Circle's contract may already take, from an earlier approval. */
  allowance: Stroops;
  /** Wei for gas. */
  gas: bigint;
}

/**
 * departed   the payer's USDC is gone from their chain; Circle has not signed for it yet
 * attested   Circle has signed; one Stellar transaction from anyone finishes the payment
 * settled    the merchant has the money
 */
export interface InboundProgress {
  stage: "departed" | "attested" | "settled";
  chain: RemoteChain;
  hash: EvmHash;
  message?: SignedMessage & { transfer: InboundTransfer };
  receipt?: PaymentReceipt;
}

/** Circle signs after seconds instead of the 15 minutes Base takes to become final. */
const FAST = 1_000;
const RATE_SCALE = 1_000_000n;
/** About a day of Base blocks, and as far back as its public nodes will look. */
const LOOKBACK_BLOCKS = 45_000n;
const MAX_DELIVERY_FEE = 10_000_000n;
const DELIVERY_SECONDS = 60;

const word = (value: bigint | number) => value.toString(16).padStart(64, "0");
const selector = (signature: string) => bytesToHex(keccak_256(utf8ToBytes(signature)));
const APPROVE = "095ea7b3";
const BALANCE_OF = "70a08231";
const ALLOWANCE = "dd62ed3e";
const BURN = selector(
  "depositForBurnWithHook(uint256,uint32,bytes32,address,bytes32,uint256,uint32,bytes)",
).slice(0, 8);
const BURNED = `0x${selector(
  "DepositForBurn(address,uint256,address,bytes32,uint32,bytes32,bytes32,uint256,uint32,bytes)",
)}`;

/**
 * The chain a customer could pay this from instead of Stellar, or null. Says only that it would
 * work. Whether it is open right now is for the service to decide.
 */
export function inboundChain(network: NetworkConfig, request: PaymentRequest): RemoteChain | null {
  const payable =
    !isRemote(request.to) &&
    request.asset === network.circleUsdc &&
    parseAmount(request.amount) % REMOTE_UNIT === 0n;
  return payable ? (network.bridge.chains[0] ?? null) : null;
}

/** Circle takes its fee out of what arrives, so it is added on top for the merchant to get it all. */
export function priceInbound(amount: Stroops, basisPoints: number): InboundQuote {
  const rate = BigInt(Math.ceil((basisPoints * Number(RATE_SCALE)) / 10_000));
  const wanted = amount / REMOTE_UNIT;
  const kept = (units: bigint) => (units * rate + RATE_SCALE - 1n) / RATE_SCALE;
  let units = (wanted * RATE_SCALE) / (RATE_SCALE - rate);
  while (units - kept(units) < wanted) units += 1n;
  return { burned: units * REMOTE_UNIT, fee: (units - wanted) * REMOTE_UNIT };
}

export async function quoteInbound(
  network: NetworkConfig,
  request: PaymentRequest,
  chain: RemoteChain,
): Promise<InboundQuote> {
  const tiers = await getJson<{ finalityThreshold: number; minimumFee: number }[]>(
    `${network.bridge.apiUrl}/v2/burn/USDC/fees/${chain.domain}/${network.bridge.domain}`,
  );
  const fast = tiers.find(({ finalityThreshold }) => finalityThreshold === FAST);
  const HIGHEST_RATE = 50;
  if (!fast || fast.minimumFee > HIGHEST_RATE) {
    throw new TotalisError("bridge_unavailable", `Circle is not serving ${chain.name} right now.`);
  }
  return priceInbound(parseAmount(request.amount), fast.minimumFee);
}

export async function loadInboundFunds(
  chain: RemoteChain,
  payer: EvmAddress,
): Promise<InboundFunds> {
  const read = (data: string) =>
    evmCall<string>(chain, "eth_call", [{ to: chain.usdc, data: `0x${data}` }, "latest"]);
  const [usdc, allowance, gas] = await Promise.all([
    read(BALANCE_OF + evmWord(payer)),
    read(ALLOWANCE + evmWord(payer) + evmWord(chain.tokenMessenger)),
    evmCall<string>(chain, "eth_getBalance", [payer, "latest"]),
  ]);
  return {
    usdc: BigInt(usdc) * REMOTE_UNIT,
    allowance: BigInt(allowance) * REMOTE_UNIT,
    gas: BigInt(gas),
  };
}

/** Lets Circle's contract take this payment and no more. */
export const approvalCall = (chain: RemoteChain, { burned }: InboundQuote): EvmCall => ({
  to: chain.usdc,
  data: `0x${APPROVE}${evmWord(chain.tokenMessenger)}${word(burned / REMOTE_UNIT)}`,
});

/** The payment itself. The merchant's account and the order are inside what Circle signs. */
export function inboundCall(
  network: NetworkConfig,
  request: PaymentRequest,
  chain: RemoteChain,
  { burned, fee }: InboundQuote,
): EvmCall {
  const forwarder = contractWord(network.bridge.forwarder);
  const hook = inboundHook(request);
  const head = [
    word(burned / REMOTE_UNIT),
    word(network.bridge.domain),
    forwarder,
    evmWord(chain.usdc),
    forwarder,
    word(fee / REMOTE_UNIT),
    word(FAST),
    word(8 * 32),
  ].join("");
  const tail = word(hook.length / 2) + hook.padEnd(Math.ceil(hook.length / 64) * 64, "0");
  return { to: chain.tokenMessenger, data: `0x${BURN}${head}${tail}` };
}

interface EvmReceipt {
  status: string;
}

/** Null while the chain has not included it. Throws if it was included and failed. */
export async function inboundIncluded(chain: RemoteChain, hash: string): Promise<true | null> {
  const receipt = await evmCall<EvmReceipt | null>(chain, "eth_getTransactionReceipt", [hash]);
  if (!receipt) return null;
  if (receipt.status !== "0x1") {
    throw new TotalisError(
      "rejected_transaction",
      `The transaction failed on ${chain.name}. No USDC left your wallet, only the gas.`,
    );
  }
  return true;
}

/** A payment this account already sent for this request, so nobody pays twice after a reload. */
export async function findInbound(
  chain: RemoteChain,
  request: PaymentRequest,
  payer: EvmAddress,
): Promise<EvmHash | null> {
  const hook = inboundHook(request);
  const logs = await recentBurns(chain, payer);
  return logs.find(({ data }) => data.toLowerCase().includes(hook))?.transactionHash ?? null;
}

interface BurnLog {
  transactionHash: EvmHash;
  data: string;
}

async function recentBurns(chain: RemoteChain, payer?: EvmAddress): Promise<BurnLog[]> {
  const head = BigInt(await evmCall<string>(chain, "eth_blockNumber", []));
  const from = head > LOOKBACK_BLOCKS ? head - LOOKBACK_BLOCKS : 0n;
  return evmCall<BurnLog[]>(chain, "eth_getLogs", [
    {
      address: chain.tokenMessenger,
      fromBlock: `0x${from.toString(16)}`,
      toBlock: "latest",
      topics: [BURNED, `0x${evmWord(chain.usdc)}`, ...(payer ? [`0x${evmWord(payer)}`] : [])],
    },
  ]);
}

export interface Departure {
  hash: EvmHash;
  /** The merchant's account on Stellar. */
  account: string;
}

/**
 * Every Totalis payment that left this chain in the last day, from its public log. It lets a server
 * finish payments whose customer closed the page, without having been told about them.
 */
export async function listInbound(
  network: NetworkConfig,
  chain: RemoteChain,
): Promise<Departure[]> {
  const forwarder = contractWord(network.bridge.forwarder);
  return (await recentBurns(chain)).flatMap(({ transactionHash: hash, data }) => {
    const words = data.replace(/^0x/, "").toLowerCase().match(/.{64}/g) ?? [];
    const [, recipient, domain, , , , offset] = words;
    if (recipient !== forwarder || parseInt(domain!, 16) !== network.bridge.domain) return [];
    const start = parseInt(offset!, 16) / 32;
    const length = parseInt(words[start] ?? "0", 16);
    const account = readHook(
      words
        .slice(start + 1)
        .join("")
        .slice(0, length * 2),
    );
    return account ? [{ hash, account }] : [];
  });
}

/** What Circle signed for a payment to this account, or null while it has not. */
export async function loadArrival(
  network: NetworkConfig,
  chain: RemoteChain,
  { hash, account }: Departure,
): Promise<SignedMessage | null> {
  const signed = await signedMessages(network, chain, hash);
  const match = signed.find(({ message }) => {
    const arrival = readArrival(network, message);
    return arrival !== null && readHook(arrival.hook) === account;
  });
  return match ? { body: match.message, attestation: match.attestation } : null;
}

interface CircleMessage {
  status: string;
  message: string;
  attestation: string;
}

export interface SignedMessage {
  body: string;
  attestation: string;
}

async function signedMessages(
  network: NetworkConfig,
  chain: RemoteChain,
  hash: EvmHash,
): Promise<CircleMessage[]> {
  try {
    const { messages } = await getJson<{ messages: CircleMessage[] }>(
      `${network.bridge.apiUrl}/v2/messages/${chain.domain}?transactionHash=${hash}`,
    );
    return messages.filter(({ status }) => status === "complete");
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return [];
    throw error;
  }
}

/** Where a payment sent from another chain is now. Null if that transaction is not this payment. */
export async function trackInbound(
  network: NetworkConfig,
  request: PaymentRequest,
  chain: RemoteChain,
  hash: string,
): Promise<InboundProgress | null> {
  if (!isEvmHash(hash)) return null;
  const departed: InboundProgress = { stage: "departed", chain, hash };
  const signed = await signedMessages(network, chain, hash);
  if (signed.length === 0) return departed;
  const match = signed.flatMap(({ message, attestation }) => {
    const transfer = readInbound(network, request, message);
    return transfer ? [{ body: message, attestation, transfer }] : [];
  })[0];
  if (!match) return null;
  const found = await findPayment(network, request);
  if (found.status === "paid") {
    return { ...departed, stage: "settled", message: match, receipt: found.receipt };
  }
  return { ...departed, stage: "attested", message: match };
}

export const isEvmHash = (hash: string): hash is EvmHash => /^0x[0-9a-f]{64}$/i.test(hash);

/** Mints on Stellar and pays the merchant in one step. Anyone may send it; only they are paid. */
export async function buildInboundDelivery(
  network: NetworkConfig,
  { body, attestation }: SignedMessage,
  sender: Payer,
): Promise<Transaction> {
  const bytes = (hex: string) => xdr.ScVal.scvBytes(Buffer.from(hex.replace(/^0x/, ""), "hex"));
  const server = new rpc.Server(network.rpcUrl);
  const transaction = new TransactionBuilder(new Account(sender.address, sender.sequence), {
    fee: "10000",
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime: Math.floor(Date.now() / 1000) + DELIVERY_SECONDS },
  })
    .addOperation(
      new Contract(network.bridge.forwarder).call(
        "mint_and_forward",
        bytes(body),
        bytes(attestation),
      ),
    )
    .build();
  const simulation = await server.simulateTransaction(transaction);
  if (rpc.Api.isSimulationError(simulation)) {
    throw new TotalisError("bridge_unavailable", "Stellar did not accept the delivery yet.", {
      cause: simulation.error,
    });
  }
  const delivery = rpc.assembleTransaction(transaction, simulation).build();
  if (BigInt(delivery.fee) > MAX_DELIVERY_FEE) {
    throw new TotalisError("bridge_unavailable", "Delivery on Stellar costs too much right now.");
  }
  return delivery;
}

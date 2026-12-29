import {
  assertRemoteCanReceive,
  assetCode,
  findReceiverProblem,
  loadAccount,
  buildTrustline,
  parseRemoteAccount,
  remoteAccount,
  submitClassic,
  TotalisError,
  type AssetId,
  type NetworkConfig,
  type ReceiverProblem,
  type RemoteChain,
  type Stroops,
} from "@totalis/core";
import { StrKey } from "@stellar/stellar-sdk";
import { loadService } from "./service";
import { readTransaction, type ConnectedWallet } from "./wallet";

export type ReceiverCheck =
  | { state: "ready" }
  /** Its owner can fix this one by approving the asset. */
  | { state: "needs-asset" }
  | { state: "problem"; message: string };

export interface Receiver {
  network: NetworkConfig;
  /** Null for an account on Stellar. */
  chain: RemoteChain | null;
  account: string;
  asset: AssetId;
  amount: Stroops;
}

export const looksComplete = (chain: RemoteChain | null, account: string) =>
  chain ? /^0x[0-9a-fA-F]{40}$/.test(account) : StrKey.isValidEd25519PublicKey(account);

const PROBLEMS: Record<Exclude<ReceiverProblem, "no_trustline">, (network: string) => string> = {
  no_account: (network) =>
    network === "testnet"
      ? "This account does not exist on testnet yet. In your wallet, switch to Test Net and use its free test funding."
      : "This account does not exist on mainnet yet. It opens when someone sends it at least 1 XLM.",
  needs_memo: () =>
    "This is a shared deposit address, like an exchange's. It needs its own memo, so it cannot be paid here.",
  frozen: () => "The issuer of this asset has not approved this account to hold it.",
  full: () => "This account has set a limit on this asset that the payment would pass.",
};

/** Everything that would make a request to this account unpayable, in its owner's words. */
export async function checkReceiver(receiver: Receiver): Promise<ReceiverCheck> {
  const { network, chain, account, asset, amount } = receiver;
  try {
    if (chain) {
      const destination = parseRemoteAccount(network.bridge.chains, remoteAccount(chain, account));
      await assertRemoteCanReceive(destination);
      return { state: "ready" };
    }
    const [problem, service] = await Promise.all([
      findReceiverProblem(network, account, asset, amount),
      network.access === "pilot" ? loadService(network.name, account) : null,
    ]);
    if (service?.invited === false && service.base.closed) {
      return { state: "problem", message: "This account is not in the mainnet pilot." };
    }
    if (problem === "no_trustline") return { state: "needs-asset" };
    if (problem) return { state: "problem", message: PROBLEMS[problem](network.name) };
    return { state: "ready" };
  } catch (error) {
    if (error instanceof TotalisError && error.code !== "network_unavailable") {
      return { state: "problem", message: error.message };
    }
    throw error;
  }
}

/** The wallet's owner approves holding the asset. Stellar needs that before anyone can send it. */
export async function acceptAsset(
  network: NetworkConfig,
  wallet: ConnectedWallet,
  asset: AssetId,
): Promise<void> {
  const account = await loadAccount(network, wallet.address);
  if (!account) {
    throw new TotalisError("account_not_found", PROBLEMS.no_account(network.name));
  }
  const owner = { address: wallet.address, sequence: account.sequence };
  const transaction = buildTrustline(network, owner, asset);
  const signed = readTransaction(network, await wallet.sign(transaction.toXDR()));
  await submitClassic(network, signed, Number(transaction.timeBounds!.maxTime));
}

export const needsAssetMessage = (asset: AssetId) =>
  `This account has not agreed to hold ${assetCode(asset)} yet, so nobody can send it any. Its owner approves that once.`;

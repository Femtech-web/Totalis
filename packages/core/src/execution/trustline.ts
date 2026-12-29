import { Account, Operation, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { toSdkAsset, type AssetId } from "../assets/asset";
import type { NetworkConfig } from "../network";
import { MAX_FEE_PER_OPERATION, QUOTE_SECONDS, type Payer } from "./build";

/**
 * Lets an account hold an asset, which Stellar requires before anyone can send it. The owner signs
 * and pays for it: the network fee, and 0.5 XLM that stays reserved until they undo it.
 */
export function buildTrustline(
  network: NetworkConfig,
  owner: Payer,
  asset: AssetId,
  now = Date.now(),
): Transaction {
  return new TransactionBuilder(new Account(owner.address, owner.sequence), {
    fee: MAX_FEE_PER_OPERATION.toString(),
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime: Math.floor(now / 1000) + QUOTE_SECONDS },
  })
    .addOperation(Operation.changeTrust({ asset: toSdkAsset(asset) }))
    .build();
}

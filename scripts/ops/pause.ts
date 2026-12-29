/**
 * Stops or resumes every new payment at once, on every server, without a deploy.
 *
 *   TOTALIS_SPONSOR=S… pnpm ops:pause testnet "Paused while we check something."
 *   TOTALIS_SPONSOR=S… pnpm ops:pause testnet --resume
 *
 * It writes one data entry on the sponsor account. Servers read that account before each payment,
 * and refuse while the entry exists. Payments already signed by the sponsor still settle.
 */
import { Account, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { loadAccount, NETWORKS, PAUSE_ENTRY, submitClassic, type NetworkName } from "@totalis/core";

const [name, message] = process.argv.slice(2);
const secret = process.env.TOTALIS_SPONSOR;
if ((name !== "testnet" && name !== "mainnet") || !message || !secret) {
  console.error('Usage: TOTALIS_SPONSOR=S… pnpm ops:pause <testnet|mainnet> "<reason>" | --resume');
  process.exit(1);
}
const network = NETWORKS[name satisfies NetworkName];
const sponsor = Keypair.fromSecret(secret);
const account = await loadAccount(network, sponsor.publicKey());
if (!account) throw new Error("The sponsor account does not exist on this network");
const deadline = Math.floor(Date.now() / 1000) + 60;
const transaction = new TransactionBuilder(new Account(account.id, account.sequence), {
  fee: "100000",
  networkPassphrase: network.passphrase,
  timebounds: { minTime: 0, maxTime: deadline },
})
  .addOperation(
    // Data entries hold 64 bytes.
    Operation.manageData({
      name: PAUSE_ENTRY,
      value: message === "--resume" ? null : message.slice(0, 64),
    }),
  )
  .build();
transaction.sign(sponsor);
const { hash } = await submitClassic(network, transaction, deadline);
console.log(`${message === "--resume" ? "Resumed" : "Paused"} on ${name}: ${hash}`);

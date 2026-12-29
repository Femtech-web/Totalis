/**
 * Each payment leaves an account behind that stops the request being paid twice. Once the request
 * has expired nothing can pay it any more, so this closes the account and its 1.5 XLM reserve
 * returns to the sponsor.
 *
 *   pnpm ops:release <testnet|mainnet>
 */
import { fileURLToPath } from "node:url";
import { Account, Operation, TransactionBuilder, type Keypair } from "@stellar/stellar-sdk";
import {
  getJson,
  loadAccount,
  NETWORKS,
  onceUntil,
  submitClassic,
  type HorizonAccount,
  type NetworkConfig,
} from "@totalis/core";
import { readNetwork, sponsorKey } from "./keys";

const GRACE_SECONDS = 600;
/** Also the most operations one transaction can carry. */
const PAGE = 100;

export async function releaseSettledRequests(
  network: NetworkConfig,
  sponsor: Keypair,
): Promise<number> {
  const address = sponsor.publicKey();
  let released = 0;
  let url: string | undefined = `${network.horizonUrl}/accounts?sponsor=${address}&limit=${PAGE}`;
  while (url) {
    const page: {
      _embedded: { records: HorizonAccount[] };
      _links: { next?: { href: string } };
    } = await getJson(url);
    const { records } = page._embedded;
    const over = records.filter(({ home_domain }) => {
      const until = onceUntil(home_domain);
      return until !== null && until + GRACE_SECONDS < Date.now() / 1000;
    });
    if (over.length) await close(network, sponsor, over);
    released += over.length;
    url = records.length === PAGE ? page._links.next?.href : undefined;
  }
  return released;
}

async function close(
  network: NetworkConfig,
  sponsor: Keypair,
  accounts: readonly HorizonAccount[],
): Promise<void> {
  const address = sponsor.publicKey();
  const account = await loadAccount(network, address);
  if (!account) throw new Error("The sponsor account does not exist on this network");
  const deadline = Math.floor(Date.now() / 1000) + 60;
  const builder = new TransactionBuilder(new Account(address, account.sequence), {
    fee: "10000",
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime: deadline },
  });
  for (const { id } of accounts) {
    builder.addOperation(Operation.accountMerge({ source: id, destination: address }));
  }
  const transaction = builder.build();
  transaction.sign(sponsor);
  await submitClassic(network, transaction, deadline);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const name = readNetwork(process.argv[2]);
  if (!name) {
    console.error("Usage: pnpm ops:release <testnet|mainnet>");
    process.exit(1);
  }
  const released = await releaseSettledRequests(NETWORKS[name], sponsorKey(name));
  console.log(`Released ${released} settled requests on ${name}.`);
}

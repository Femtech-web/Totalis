import { Asset, Keypair, rpc, StrKey, xdr } from "@stellar/stellar-sdk";
import {
  NATIVE,
  toDecimal,
  toSdkAsset,
  type HorizonAccount,
  type HorizonBalance,
} from "@totalis/core";
import { mapLimit, network, patiently } from "./lib";

const KEYS_PER_REQUEST = 200;
const MEMO_REQUIRED = "config.memo_required";

const server = new rpc.Server(network.rpcUrl);
const credits = network.assets.filter(({ id }) => id !== NATIVE);

const idOf = (address: string) => Keypair.fromPublicKey(address).xdrAccountId();
const accountKey = (address: string) =>
  xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: idOf(address) }));

/** Everything the study needs that counts as a subentry of the account. */
function subentryKeys(address: string): xdr.LedgerKey[] {
  const accountId = idOf(address);
  return [
    xdr.LedgerKey.data(new xdr.LedgerKeyData({ accountId, dataName: MEMO_REQUIRED })),
    ...credits.map(({ id }) =>
      xdr.LedgerKey.trustline(
        new xdr.LedgerKeyTrustLine({
          accountId,
          asset: toSdkAsset(id).toTrustLineXdrObject(),
        }),
      ),
    ),
  ];
}

/**
 * Reads accounts straight from current ledger state, many per request. Shaped like Horizon's
 * response so the study runs through exactly the same balance logic as the product.
 */
export async function loadAccounts(addresses: readonly string[]): Promise<HorizonAccount[]> {
  const accounts = await readEntries(addresses.map(accountKey));
  const withSubentries = accounts.flatMap((entry) =>
    entry.type === "account" && Number(entry.account.numSubEntries) > 0
      ? [ownerOf(entry.account.accountId)]
      : [],
  );
  const subentries = await readEntries(withSubentries.flatMap(subentryKeys));
  return assemble([...accounts, ...subentries]);
}

async function readEntries(keys: readonly xdr.LedgerKey[]): Promise<xdr.LedgerEntryData[]> {
  const batches: xdr.LedgerKey[][] = [];
  for (let i = 0; i < keys.length; i += KEYS_PER_REQUEST) {
    batches.push(keys.slice(i, i + KEYS_PER_REQUEST));
  }
  const loaded = await mapLimit(batches, 3, async (batch) => {
    const { entries } = await patiently(() => server.getLedgerEntries(...batch));
    return entries.map(({ val }) => val);
  });
  return loaded.flat();
}

function assemble(entries: xdr.LedgerEntryData[]): HorizonAccount[] {
  const accounts = new Map<string, HorizonAccount>();
  const lines: { owner: string; line: HorizonBalance }[] = [];
  const memoRequired = new Set<string>();
  for (const entry of entries) {
    if (entry.type === "account") {
      const { accountId, balance, numSubEntries, seqNum, ext } = entry.account;
      const id = ownerOf(accountId);
      const v1 = ext.type === "v1" ? ext.v1 : null;
      const v2 = v1?.ext.type === "v2" ? v1.ext.v2 : null;
      accounts.set(id, {
        id,
        sequence: String(seqNum),
        subentry_count: Number(numSubEntries),
        num_sponsoring: Number(v2?.numSponsoring ?? 0),
        num_sponsored: Number(v2?.numSponsored ?? 0),
        balances: [
          {
            asset_type: "native",
            balance: toDecimal(BigInt(balance)),
            selling_liabilities: toDecimal(BigInt(v1?.liabilities.selling ?? 0)),
          },
        ],
      });
    } else if (entry.type === "data") {
      memoRequired.add(ownerOf(entry.data.accountId));
    } else if (entry.type === "trustline") {
      const { accountId, asset, balance, limit, flags, ext } = entry.trustLine;
      const { code, issuer } = Asset.fromOperation(asset as unknown as xdr.Asset);
      const v1 = ext.type === "v1" ? ext.v1 : null;
      lines.push({
        owner: ownerOf(accountId),
        line: {
          asset_type: code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12",
          asset_code: code,
          asset_issuer: issuer,
          balance: toDecimal(BigInt(balance)),
          limit: toDecimal(BigInt(limit)),
          selling_liabilities: toDecimal(BigInt(v1?.liabilities.selling ?? 0)),
          is_authorized: (Number(flags) & 1) === 1,
        },
      });
    }
  }
  for (const { owner, line } of lines) accounts.get(owner)?.balances.push(line);
  for (const owner of memoRequired) {
    const account = accounts.get(owner);
    if (account) account.data = { [MEMO_REQUIRED]: "1" };
  }
  return [...accounts.values()];
}

/** An account id is a four-byte key type followed by the 32-byte public key. */
function ownerOf(id: xdr.PublicKey): string {
  return StrKey.encodeEd25519PublicKey(id.toXDR().slice(4));
}

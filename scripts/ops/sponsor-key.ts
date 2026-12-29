/**
 * Creates the mainnet account that pays network fees, and nothing else.
 *
 *   pnpm mainnet:key
 *
 * The key stays in an ignored file on this machine and is never printed. Running it again shows
 * the same address.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { MAINNET_SPONSOR_FILE, sponsorKey } from "./keys";

if (!existsSync(MAINNET_SPONSOR_FILE)) {
  mkdirSync(dirname(MAINNET_SPONSOR_FILE), { recursive: true });
  const content = JSON.stringify({ sponsor: Keypair.random().secret() }, null, 2);
  writeFileSync(MAINNET_SPONSOR_FILE, content, { mode: 0o600, flag: "wx" });
}
console.log(`Sponsor address: ${sponsorKey("mainnet").publicKey()}`);

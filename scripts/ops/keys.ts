import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import type { NetworkName } from "@totalis/core";

const SECRETS = resolve(fileURLToPath(import.meta.url), "../../../.secrets");
export const MAINNET_SPONSOR_FILE = resolve(SECRETS, "mainnet-sponsor.json");

export function readNetwork(name: string | undefined): NetworkName | null {
  return name === "testnet" || name === "mainnet" ? name : null;
}

/** The account that pays our network fees. From TOTALIS_SPONSOR, or this machine's ignored files. */
export function sponsorKey(name: NetworkName): Keypair {
  const given = process.env.TOTALIS_SPONSOR;
  if (given) return Keypair.fromSecret(given);
  const file = name === "mainnet" ? MAINNET_SPONSOR_FILE : resolve(SECRETS, "testnet.json");
  if (!existsSync(file)) {
    throw new Error(`Set TOTALIS_SPONSOR, or create ${file.split("/").slice(-2).join("/")} first.`);
  }
  const saved = JSON.parse(readFileSync(file, "utf8")) as { sponsor: string };
  return Keypair.fromSecret(saved.sponsor);
}

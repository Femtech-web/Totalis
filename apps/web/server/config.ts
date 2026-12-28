import "server-only";
import { Keypair } from "@stellar/stellar-sdk";
import { NETWORKS, TotalisError } from "@totalis/core";

export const testnet = NETWORKS.testnet;

function key(name: string): Keypair {
  const secret = process.env[name];
  if (!secret) {
    throw new TotalisError("network_unavailable", "This service is not configured yet.", {
      cause: `${name} is missing`,
    });
  }
  return Keypair.fromSecret(secret);
}

export const sponsorKey = () => key("TOTALIS_SPONSOR_SECRET");
export const faucetKey = () => key("TOTALIS_FAUCET_SECRET");

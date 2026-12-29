import type { NetworkName } from "@totalis/core";

/** Test money and real money must never look alike. */
export function NetworkBadge({ network }: { network: NetworkName }) {
  return network === "testnet" ? (
    <span className="border border-mist px-2 py-0.5 text-[13px] text-slate">Testnet</span>
  ) : (
    <span className="border border-alert bg-alert-wash px-2 py-0.5 text-[13px] font-medium text-alert">
      Mainnet · real money
    </span>
  );
}

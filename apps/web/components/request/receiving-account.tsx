"use client";

import { useState } from "react";
import {
  assetCode,
  type AssetId,
  type NetworkConfig,
  type RemoteChain,
  type Stroops,
} from "@totalis/core";
import { useReceiver } from "@/hooks/use-receiver";
import { connectEvm } from "@/lib/evm";
import { errorMessage, shortAddress } from "@/lib/format";
import { acceptAsset, needsAssetMessage } from "@/lib/receiver";
import { connectWallet } from "@/lib/wallet";
import { Button, TextButton } from "../ui/button";
import { Field, Input } from "../ui/field";
import { Notice } from "../ui/notice";

/** Where the merchant is paid: typed in, or taken from their own wallet. */
export function ReceivingAccount({
  network,
  chain,
  asset,
  amount,
  account,
  sample,
  onChange,
}: {
  network: NetworkConfig;
  chain: RemoteChain | null;
  asset: AssetId;
  amount: Stroops;
  account: string;
  /** The sample shop's address, for trying the page without an account. */
  sample: string | null;
  onChange: (account: string) => void;
}) {
  const { check, again } = useReceiver({ network, chain, account, asset, amount });
  const [busy, setBusy] = useState<"connecting" | "approving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const symbol = assetCode(asset);

  async function run(step: "connecting" | "approving", work: () => Promise<void>) {
    setError(null);
    setBusy(step);
    try {
      await work();
    } catch (cause) {
      setError(errorMessage(cause).replace(" Nothing was exchanged or paid.", ""));
    } finally {
      setBusy(null);
    }
  }

  const fill = () =>
    run("connecting", async () => {
      const { address } = await (chain ? connectEvm(chain) : connectWallet(network));
      onChange(address);
    });

  const approve = () =>
    run("approving", async () => {
      const wallet = await connectWallet(network);
      if (wallet.address !== account) {
        throw new Error(
          `Your wallet opened ${shortAddress(wallet.address)}. Choose the account above in it, or use that one instead.`,
        );
      }
      await acceptAsset(network, wallet, asset);
      again();
    });

  return (
    <div>
      <Field
        label={`Your ${chain?.name ?? `Stellar ${network.name}`} address`}
        htmlFor="account"
        hint={
          <span className="flex flex-wrap gap-x-5 gap-y-1">
            <TextButton
              className="text-[13px]"
              disabled={busy !== null}
              onClick={() => void fill()}
            >
              {busy === "connecting" ? "Waiting for your wallet" : "Use my wallet"}
            </TextButton>
            {sample && (
              <TextButton className="text-[13px]" onClick={() => onChange(sample)}>
                Use the sample shop&apos;s address
              </TextButton>
            )}
          </span>
        }
      >
        <Input
          id="account"
          required
          placeholder={chain ? "0x…" : "G…"}
          value={account}
          onChange={(event) => onChange(event.target.value.trim())}
        />
      </Field>
      <div aria-live="polite">
        {check === "checking" && (
          <p className="mt-2 text-[13px] text-slate">Checking that it can be paid</p>
        )}
        {check && check !== "checking" && check.state === "ready" && (
          <p className="mt-2 flex items-center gap-2 text-[13px]">
            <span aria-hidden="true" className="size-2.5 bg-ink" />
            Ready to receive {symbol}
          </p>
        )}
        {check && check !== "checking" && check.state === "problem" && (
          <div className="mt-3">
            <Notice tone="alert">{check.message}</Notice>
          </div>
        )}
        {check && check !== "checking" && check.state === "needs-asset" && (
          <div className="mt-3 space-y-3">
            <Notice>
              {needsAssetMessage(asset)} Stellar sets aside 0.5 XLM of the account for it.
            </Notice>
            <Button
              tone="quiet"
              className="w-full"
              disabled={busy !== null}
              onClick={() => void approve()}
            >
              {busy === "approving" ? "Approve it in your wallet" : `Add ${symbol} with my wallet`}
            </Button>
          </div>
        )}
        {error && (
          <div className="mt-3">
            <Notice tone="alert">{error}</Notice>
          </div>
        )}
      </div>
    </div>
  );
}

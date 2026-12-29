"use client";

import { useState, type FormEvent } from "react";
import { StrKey } from "@stellar/stellar-sdk";
import { usePower } from "@/hooks/use-power";
import { UseNetwork } from "../site/network";
import { Button } from "../ui/button";
import { Field, Input } from "../ui/field";
import { Notice } from "../ui/notice";
import { PowerReport } from "./power-report";

export function PowerPanel() {
  const state = usePower();
  const { network, busy, error, elsewhere, power } = state;
  const [address, setAddress] = useState("");
  const [typing, setTyping] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!StrKey.isValidEd25519PublicKey(address.trim())) {
      return setTyping("Enter a public address. It starts with G and has 56 characters.");
    }
    setTyping(null);
    void state.checkAddress(address.trim());
  }

  return (
    <div>
      <div className="space-y-6 border border-line bg-surface p-5 sm:p-8">
        <Field label="Amount to pay, in USDC" htmlFor="check-amount">
          <Input
            id="check-amount"
            required
            inputMode="decimal"
            value={state.amount}
            onChange={(event) => state.setAmount(event.target.value)}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button
            tone="dark"
            mark="→"
            disabled={busy !== null}
            onClick={() => void state.checkMine(setAddress)}
          >
            {busy === "wallet" ? "Waiting for your wallet" : "Use my wallet"}
          </Button>
          <Button
            tone="quiet"
            mark="→"
            disabled={busy !== null}
            onClick={() => void state.checkExample()}
          >
            {busy === "example" ? "Reading live markets" : "Try an example wallet"}
          </Button>
        </div>
        <form onSubmit={submit} className="border-t border-line pt-6">
          <Field
            label="Or any public Stellar address"
            htmlFor="address"
            hint="Read only. We never ask for a secret key, and you should never enter one."
          >
            <span className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <Input
                id="address"
                required
                placeholder="G…"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
              />
              <Button type="submit" tone="quiet" disabled={busy !== null}>
                {busy === "address" ? "Reading" : "Check"}
              </Button>
            </span>
          </Field>
        </form>
        {(typing || error) && (
          <Notice tone="alert">
            {typing ?? error}
            {!typing && elsewhere && (
              <span className="block">
                <UseNetwork name={elsewhere}>Switch to {elsewhere}</UseNetwork>
              </span>
            )}
          </Notice>
        )}
        {network.name === "testnet" && (
          <p className="text-[13px] text-slate">
            Testnet prices are not real prices.{" "}
            <UseNetwork name="mainnet">Use real prices from mainnet</UseNetwork>
          </p>
        )}
      </div>
      {power && <PowerReport state={state} power={power} />}
    </div>
  );
}

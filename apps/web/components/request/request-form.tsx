"use client";

import { useState, type FormEvent } from "react";
import {
  createRequest,
  encodeRequest,
  parseAmount,
  remoteAccount,
  type AssetId,
  type NetworkConfig,
} from "@totalis/core";
import { isInvestment } from "@/lib/assets";
import { errorMessage } from "@/lib/format";
import { checkReceiver, needsAssetMessage } from "@/lib/receiver";
import { Button } from "../ui/button";
import { Field, Input, Select } from "../ui/field";
import { Notice } from "../ui/notice";
import { ReceivingAccount } from "./receiving-account";

const DAY = 86_400;

/** Addresses of the sample shop, which exists on testnet only. */
export interface Samples {
  stellar: string;
  remote: string;
}

/** Real money: a small cap, paid in USDC on Stellar. */
export interface Limit {
  maximum: string;
  payers: "pilot" | "base" | "both";
}

const PAYERS: Record<Limit["payers"], string> = {
  pilot: "from an invited Stellar account",
  base: "from USDC on Base",
  both: "from USDC on Base or an invited Stellar account",
};

const tidy = (amount: string) => amount.trim().replace(/,/g, "").replace(/^\./, "0.");

function amountOf(input: string): bigint {
  try {
    return parseAmount(tidy(input));
  } catch {
    return 0n;
  }
}

export function RequestForm({
  network,
  samples,
  limit,
  onCreated,
}: {
  network: NetworkConfig;
  samples?: Samples;
  limit?: Limit;
  onCreated: (token: string) => void;
}) {
  const chains = limit ? [] : network.bridge.chains;
  const assets = network.assets.filter((asset) =>
    limit ? asset.id === network.circleUsdc : !isInvestment(asset),
  );
  /** Empty for Stellar, otherwise the chain id. */
  const [chainId, setChainId] = useState("");
  const chain = chains.find((item) => String(item.chainId) === chainId) ?? null;
  const [account, setAccount] = useState("");
  const [amount, setAmount] = useState("");
  const [chosen, setAsset] = useState<AssetId>(network.circleUsdc);
  const [title, setTitle] = useState("");
  const [merchantName, setMerchantName] = useState("");
  const [days, setDays] = useState("1");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const asset = chain ? network.circleUsdc : chosen;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setWorking(true);
    try {
      const request = createRequest({
        network: network.name,
        to: chain ? remoteAccount(chain, account) : account,
        asset,
        amount: tidy(amount),
        title,
        ...(merchantName.trim() ? { merchantName } : {}),
        expiresInSeconds: Number(days) * DAY,
      });
      const due = parseAmount(request.amount);
      if (limit && due > parseAmount(limit.maximum)) {
        throw new Error(`A mainnet payment can be ${Number(limit.maximum)} USDC at most.`);
      }
      const check = await checkReceiver({ network, chain, account, asset, amount: due });
      if (check.state === "needs-asset") throw new Error(needsAssetMessage(asset));
      if (check.state === "problem") throw new Error(check.message);
      onCreated(encodeRequest(request));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setWorking(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="space-y-6 border border-line bg-surface p-5 sm:p-8"
    >
      <div className="grid gap-6 sm:grid-cols-2">
        <Field
          label="Amount"
          htmlFor="amount"
          hint={
            limit &&
            `Real money. At most ${Number(limit.maximum)} USDC, paid ${PAYERS[limit.payers]}.`
          }
        >
          <Input
            id="amount"
            required
            inputMode="decimal"
            placeholder="10.00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </Field>
        <Field label="Receive" htmlFor="asset">
          <Select
            id="asset"
            value={asset}
            disabled={chain !== null}
            onChange={(event) => setAsset(event.target.value)}
          >
            {assets.map(({ id, code, name, note }) => (
              <option key={id} value={id}>
                {note ? `${code}, ${name}` : code}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {chains.length > 0 && (
        <Field
          label="Arrives on"
          htmlFor="chain"
          hint={
            chain &&
            `USDC only. Circle moves it to ${chain.name}, and the customer pays its delivery charge.`
          }
        >
          <Select
            id="chain"
            value={chainId}
            onChange={(event) => {
              setChainId(event.target.value);
              setAccount("");
            }}
          >
            <option value="">Stellar {network.name}</option>
            {chains.map(({ chainId: id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <ReceivingAccount
        network={network}
        chain={chain}
        asset={asset}
        amount={amountOf(amount)}
        account={account}
        sample={samples ? (chain ? samples.remote : samples.stellar) : null}
        onChange={setAccount}
      />
      <Field label="What it is for" htmlFor="title">
        <Input
          id="title"
          required
          maxLength={120}
          placeholder="Logo design, final payment"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>
      <div className="grid gap-6 sm:grid-cols-[1fr_140px]">
        <Field label="Your name (optional)" htmlFor="merchant">
          <Input
            id="merchant"
            maxLength={60}
            value={merchantName}
            onChange={(event) => setMerchantName(event.target.value)}
          />
        </Field>
        <Field label="Valid for" htmlFor="days">
          <Select id="days" value={days} onChange={(event) => setDays(event.target.value)}>
            <option value="1">1 day</option>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
          </Select>
        </Field>
      </div>
      {error && <Notice tone="alert">{error}</Notice>}
      <Button type="submit" tone="primary" mark="→" disabled={working} className="w-full">
        {working ? "Checking your account" : "Create payment link"}
      </Button>
    </form>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import {
  assertCanReceive,
  assertRemoteCanReceive,
  createRequest,
  encodeRequest,
  NETWORKS,
  parseAmount,
  parseRemoteAccount,
  remoteAccount,
  type AssetId,
  type NetworkConfig,
} from "@totalis/core";
import { errorMessage } from "@/lib/format";
import { useNetwork } from "@/lib/network";
import { UseNetwork, useService } from "./site/network";
import { Button, ButtonLink } from "./ui/button";
import { Field, Input, Select } from "./ui/field";
import { Notice } from "./ui/notice";

const DAY = 86_400;

/** Addresses of the sample shop, which exists on testnet only. */
interface Samples {
  stellar: string;
  remote: string;
}

export function CreateForm({ samples }: { samples: Samples }) {
  const name = useNetwork();
  const service = useService();
  if (name === "testnet")
    return <RequestForm key={name} network={NETWORKS.testnet} samples={samples} />;
  if (!service?.pilot) {
    return (
      <div className="space-y-5 border border-line bg-surface p-5 sm:p-8">
        <Notice title={service ? "Mainnet payments are closed" : "Asking whether mainnet is open"}>
          {service &&
            "Nobody can pay a mainnet link yet, so we do not make them. When it opens, it starts with a few invited accounts and small amounts."}
        </Notice>
        {service && <UseNetwork name="testnet">Request a payment on testnet instead</UseNetwork>}
      </div>
    );
  }
  return <RequestForm key={name} network={NETWORKS.mainnet} pilot={service.pilot} />;
}

function RequestForm({
  network,
  samples,
  pilot,
}: {
  network: NetworkConfig;
  samples?: Samples;
  pilot?: { maximum: string };
}) {
  /** The pilot settles in USDC on Stellar only. */
  const chains = pilot ? [] : network.bridge.chains;
  const assets = pilot
    ? network.assets.filter(({ id }) => id === network.circleUsdc)
    : network.assets;
  /** Empty for Stellar, otherwise the chain id. */
  const [chainId, setChainId] = useState("");
  const chain = chains.find((item) => String(item.chainId) === chainId);
  const [account, setAccount] = useState("");
  const [amount, setAmount] = useState("");
  const [asset, setAsset] = useState<AssetId>(network.circleUsdc);
  const [title, setTitle] = useState("");
  const [merchantName, setMerchantName] = useState("");
  const [days, setDays] = useState("1");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<{ url: string; path: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setWorking(true);
    try {
      const request = createRequest({
        network: network.name,
        to: chain ? remoteAccount(chain, account.trim()) : account.trim(),
        asset: chain ? network.circleUsdc : asset,
        amount: amount.trim().replace(/,/g, "").replace(/^\./, "0."),
        title,
        ...(merchantName.trim() ? { merchantName } : {}),
        expiresInSeconds: Number(days) * DAY,
      });
      await (chain
        ? assertRemoteCanReceive(parseRemoteAccount(network.bridge.chains, request.to))
        : assertCanReceive(network, request.to, request.asset, parseAmount(request.amount)));
      const path = `/pay/${encodeRequest(request)}`;
      setLink({ path, url: `${window.location.origin}${path}` });
      setCopied(false);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setWorking(false);
    }
  }

  if (link) {
    return (
      <div className="border border-line bg-surface p-5 sm:p-8">
        <h2 className="text-[26px] font-medium tracking-[-0.03em]">Your payment link is ready</h2>
        <p className="mt-2 text-slate">
          Send it to whoever is paying. The money goes straight to your account.
        </p>
        <p className="mt-6 max-h-32 overflow-y-auto border border-line bg-wash p-4 font-mono text-[13px] break-all">
          {link.url}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button
            tone="dark"
            onClick={() =>
              void navigator.clipboard
                .writeText(link.url)
                .then(() => setCopied(true))
                .catch(() => setError("Your browser blocked copying. Select the link instead."))
            }
          >
            {copied ? "Copied" : "Copy link"}
          </Button>
          <ButtonLink href={link.path} tone="quiet" mark="→">
            Open checkout
          </ButtonLink>
          <Button tone="quiet" onClick={() => setLink(null)}>
            Make another
          </Button>
        </div>
        {error && (
          <div className="mt-6">
            <Notice tone="alert">{error}</Notice>
          </div>
        )}
      </div>
    );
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
          hint={pilot && `Real money. At most ${Number(pilot.maximum)} USDC.`}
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
            value={chain ? network.circleUsdc : asset}
            disabled={chain !== undefined}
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
      <Field
        label={`Your ${chain?.name ?? `Stellar ${network.name}`} address`}
        htmlFor="account"
        hint={
          <>
            Starts with {chain ? "0x" : "G"}.{" "}
            {samples && (
              <button
                type="button"
                className="underline decoration-mist underline-offset-4 hover:decoration-slate"
                onClick={() => setAccount(chain ? samples.remote : samples.stellar)}
              >
                Use the sample shop&apos;s address
              </button>
            )}
          </>
        }
      >
        <Input
          id="account"
          required
          placeholder={chain ? "0x…" : "G…"}
          value={account}
          onChange={(event) => setAccount(event.target.value)}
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

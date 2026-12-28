"use client";

import { useState, type FormEvent } from "react";
import {
  assertCanReceive,
  createRequest,
  encodeRequest,
  NETWORKS,
  parseAmount,
  type AssetId,
} from "@totalis/core";
import { errorMessage } from "@/lib/format";
import { Button, ButtonLink } from "./ui/button";
import { Field, Input, Select } from "./ui/field";
import { Notice } from "./ui/notice";

const network = NETWORKS.testnet;
const DAY = 86_400;

export function CreateForm({ sampleAccount }: { sampleAccount: string }) {
  const [account, setAccount] = useState("");
  const [amount, setAmount] = useState("");
  const [asset, setAsset] = useState<AssetId>(network.assets[1]!.id);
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
        network: "testnet",
        to: account.trim(),
        asset,
        amount: amount.trim().replace(/,/g, "").replace(/^\./, "0."),
        title,
        ...(merchantName.trim() ? { merchantName } : {}),
        expiresInSeconds: Number(days) * DAY,
      });
      await assertCanReceive(network, request.to, request.asset, parseAmount(request.amount));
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
      <div className="border border-line bg-white p-5 sm:p-8">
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
      className="space-y-6 border border-line bg-white p-5 sm:p-8"
    >
      <div className="grid gap-6 sm:grid-cols-[1fr_140px]">
        <Field label="Amount" htmlFor="amount">
          <Input
            id="amount"
            required
            inputMode="decimal"
            placeholder="10.00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </Field>
        <Field label="Receive in" htmlFor="asset">
          <Select id="asset" value={asset} onChange={(event) => setAsset(event.target.value)}>
            {network.assets.map(({ id, code }) => (
              <option key={id} value={id}>
                {code}
              </option>
            ))}
          </Select>
        </Field>
      </div>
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
        label="Your Stellar testnet address"
        htmlFor="account"
        hint={
          <>
            Starts with G.{" "}
            <button
              type="button"
              className="underline decoration-mist underline-offset-4 hover:decoration-slate"
              onClick={() => setAccount(sampleAccount)}
            >
              Use the sample shop&apos;s address
            </button>
          </>
        }
      >
        <Input
          id="account"
          required
          placeholder="G…"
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

"use client";

import { useState, type FormEvent } from "react";
import { StrKey } from "@stellar/stellar-sdk";
import {
  assetCode,
  formatAmount,
  NETWORKS,
  ONE,
  parsePositiveAmount,
  quotePayment,
  type NetworkName,
  type Quote,
} from "@totalis/core";
import { isInvestment } from "@/lib/assets";
import { approximate, errorMessage, money } from "@/lib/format";
import { setNetwork, useNetwork } from "@/lib/network";
import { Button } from "./ui/button";
import { Field, Input, Select } from "./ui/field";
import { FundBar } from "./ui/fund-bar";
import { Notice } from "./ui/notice";

export function CheckForm() {
  const name = useNetwork();
  const [address, setAddress] = useState("");
  const [amount, setAmount] = useState("10");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<{ name: NetworkName; quote: Quote } | null>(null);
  const quote = found?.name === name ? found.quote : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setFound(null);
    setWorking(true);
    try {
      if (!StrKey.isValidEd25519PublicKey(address.trim())) {
        throw new Error("Enter a public address. It starts with G and has 56 characters.");
      }
      parsePositiveAmount(amount.trim());
      const network = NETWORKS[name];
      const quote = await quotePayment(network, address.trim(), network.circleUsdc, amount.trim());
      setFound({ name, quote });
    } catch (cause) {
      setError(errorMessage(cause).replace(" Nothing was exchanged or paid.", ""));
    } finally {
      setWorking(false);
    }
  }

  return (
    <div>
      <form
        onSubmit={(event) => void submit(event)}
        className="space-y-6 border border-line bg-surface p-5 sm:p-8"
      >
        <Field
          label="Public Stellar address"
          htmlFor="address"
          hint="Read only. We never ask for a secret key, and you should never enter one."
        >
          <Input
            id="address"
            required
            placeholder="G…"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
        </Field>
        <div className="grid gap-6 sm:grid-cols-2">
          <Field label="Amount in USDC" htmlFor="check-amount">
            <Input
              id="check-amount"
              required
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field label="Network" htmlFor="network">
            <Select
              id="network"
              value={name}
              onChange={(event) => setNetwork(event.target.value as NetworkName)}
            >
              <option value="mainnet">Mainnet</option>
              <option value="testnet">Testnet</option>
            </Select>
          </Field>
        </div>
        <Button type="submit" tone="primary" mark="→" disabled={working} className="w-full">
          {working ? "Reading live markets" : "Check this wallet"}
        </Button>
        {error && <Notice tone="alert">{error}</Notice>}
      </form>
      {quote && <Result quote={quote} />}
    </div>
  );
}

function Result({ quote }: { quote: Quote }) {
  const plan = quote.result.ok ? quote.result.plan : null;
  const tones = new Map(quote.holdings.map(({ asset }, index) => [asset.id, index]));
  const funded = quote.holdings.filter(({ balance }) => balance > 0n);
  return (
    <section aria-live="polite" className="mt-8 border border-line bg-surface p-5 sm:p-8">
      <h2 className="text-[26px] leading-tight font-medium tracking-[-0.03em]">
        {plan
          ? plan.legs.length === 1
            ? `Yes, from ${assetCode(plan.legs[0]!.asset)} alone`
            : `Yes, from ${plan.legs.length} balances together`
          : `Not yet. It can reach ${money(quote.reachable, quote.settlement)}`}
      </h2>
      {plan && (
        <div className="mt-6">
          <FundBar
            total={Number(quote.amount)}
            segments={plan.legs.map((leg) => ({
              key: leg.asset,
              label: assetCode(leg.asset),
              weight: Number(leg.delivers),
              tone: tones.get(leg.asset) ?? 0,
            }))}
          />
        </div>
      )}
      <ul className="mt-6 border-b border-line">
        {funded.length === 0 && (
          <li className="border-t border-line py-4 text-slate">
            It holds none of the assets Totalis supports.
          </li>
        )}
        {funded.map((holding) => {
          const leg = plan?.legs.find(({ asset }) => asset === holding.asset.id);
          return (
            <li
              key={holding.asset.id}
              className="flex justify-between gap-6 border-t border-line py-3.5 text-[15px]"
            >
              <span>
                <span className="block font-medium">{holding.asset.code}</span>
                <span className="block text-[14px] text-slate">{limits(holding)}</span>
              </span>
              <span className="tabular text-right">
                <span className="block">{money(holding.spendable, holding.asset.id)}</span>
                <span className="block text-[14px] text-slate">
                  {leg
                    ? `uses ${money(leg.expected, leg.asset)}`
                    : holding.value === null
                      ? "no market"
                      : `worth ${approximate(holding.value, quote.settlement)}`}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-[14px] text-slate">
        Up to {formatAmount(quote.reachable)} {assetCode(quote.settlement)} is reachable at live
        prices, after reserves, open offers and conversion costs.
      </p>
    </section>
  );
}

function limits(holding: Quote["holdings"][number]): string {
  if (!holding.authorized) return "Frozen by its issuer";
  if (isInvestment(holding.asset)) return "An investment. Sold only if its owner agrees";
  const parts = [
    holding.reserved > 0n && `${formatAmount(holding.reserved)} reserved by the network`,
    holding.committed > 0n && `${formatAmount(holding.committed)} in open offers`,
  ].filter(Boolean);
  if (parts.length) return parts.join(", ");
  return holding.spendable > ONE / 100n ? "All of it can be spent" : "Nothing left to spend";
}

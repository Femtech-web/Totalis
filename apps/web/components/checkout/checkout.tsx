"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  assetCode,
  findAsset,
  formatAmount,
  inboundChain,
  NETWORKS,
  type PaymentRequest,
  type RemoteDestination,
} from "@totalis/core";
import { CheckoutHeader } from "@/components/site/header";
import { Facts } from "@/components/ui/disclosure";
import { TextButton } from "@/components/ui/button";
import { readSent } from "@/hooks/use-base-payment";
import { useCheckout } from "@/hooks/use-checkout";
import { dateTime, shortAddress } from "@/lib/format";
import type { PracticeProfile } from "@/lib/wallet";
import { NetworkBadge } from "../ui/badge";
import { Notice } from "../ui/notice";
import { BaseStep } from "./base-step";
import { ConnectStep } from "./connect-step";
import { ProgressStep } from "./progress-step";
import { ReceiptStep } from "./receipt-step";
import { BridgingStep, RemoteReceiptStep } from "./remote-step";
import { ReviewStep } from "./review-step";

export function Checkout({
  request,
  token,
  practice,
  fromBase: startOnBase,
  opener,
}: {
  request: PaymentRequest;
  token: string;
  practice: PracticeProfile | null;
  /** The link asked to open on paying from another chain. */
  fromBase: boolean;
  /** Origin of the shop that opened this checkout in a window, if any. */
  opener: string | null;
}) {
  const checkout = useCheckout(request, token);
  const { stage, wallet, receipt, delivery, remote, network } = checkout;
  const paidHash = stage === "paid" ? (receipt?.hash ?? delivery?.source.hash) : undefined;
  const base = useMemo(() => inboundChain(network, request), [network, request]);
  const [payingFromBase, setPayingFromBase] = useState(startOnBase);
  const fromBase = base !== null && payingFromBase && stage !== "paid";
  const started = useRef(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!practice || started.current || stage !== "connect") return;
    started.current = true;
    void checkout.practice(practice);
  }, [checkout, practice, stage]);

  useEffect(() => {
    if (base && readSent(request)) setPayingFromBase(true);
  }, [base, request]);

  useEffect(() => {
    if (!paidHash || !opener || !window.opener) return;
    (window.opener as Window).postMessage(
      { type: "totalis:paid", requestId: checkout.id, hash: paidHash },
      opener,
    );
  }, [checkout.id, opener, paidHash]);

  useEffect(() => {
    if (stage === "review" || stage === "paid") panel.current?.focus({ preventScroll: true });
  }, [stage]);

  return (
    <>
      <CheckoutHeader>
        <NetworkBadge network={network.name} />
        {wallet && stage === "review" && (
          <span className="flex items-center gap-3">
            <span className="hidden font-mono text-[13px] sm:inline">
              {shortAddress(wallet.address)}
            </span>
            <TextButton onClick={() => void checkout.disconnect()}>Change wallet</TextButton>
          </span>
        )}
      </CheckoutHeader>
      <main className="mx-auto grid max-w-[1160px] gap-x-16 gap-y-10 px-5 pt-4 pb-20 sm:px-10 sm:pt-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <Invoice request={request} remote={remote} paid={stage === "paid"} />
        <section
          ref={panel}
          tabIndex={-1}
          aria-live="polite"
          className="self-start border border-line bg-surface p-5 outline-none sm:p-8"
        >
          {fromBase && (
            <BaseStep
              checkout={checkout}
              request={request}
              token={token}
              chain={base}
              onBack={() => setPayingFromBase(false)}
            />
          )}
          {!fromBase && stage === "expired" && (
            <Notice title="This payment request has expired">
              <p>
                Ask {request.merchantName ?? "the merchant"} for a new one. You were not charged.
              </p>
            </Notice>
          )}
          {!fromBase && stage === "blocked" && (
            <Notice title={`This account cannot receive ${assetCode(request.asset)} yet`}>
              <p>
                {remote
                  ? `Circle does not allow this address to hold USDC on ${remote.chain.name}.`
                  : `${request.merchantName ?? "The merchant"} has to add ${assetCode(request.asset)} to their Stellar account first.`}{" "}
                You were not charged.
              </p>
            </Notice>
          )}
          {!fromBase && (stage === "connect" || stage === "connecting" || stage === "quoting") && (
            <ConnectStep
              checkout={checkout}
              request={request}
              autoPractice={practice !== null}
              onBase={base && { chain: base.name, open: () => setPayingFromBase(true) }}
            />
          )}
          {stage === "review" && <ReviewStep checkout={checkout} request={request} />}
          {(stage === "signing" || stage === "submitting" || stage === "confirming") && (
            <ProgressStep checkout={checkout} />
          )}
          {delivery && remote && stage === "bridging" && (
            <BridgingStep
              request={request}
              delivery={delivery}
              destination={remote}
              network={network}
              opener={opener}
            />
          )}
          {delivery && remote && stage === "paid" && (
            <RemoteReceiptStep
              request={request}
              delivery={delivery}
              destination={remote}
              network={network}
              opener={opener}
            />
          )}
          {stage === "paid" && receipt && (
            <ReceiptStep request={request} receipt={receipt} network={network} opener={opener} />
          )}
        </section>
      </main>
    </>
  );
}

function Invoice({
  request,
  remote,
  paid,
}: {
  request: PaymentRequest;
  remote: RemoteDestination | null;
  paid: boolean;
}) {
  const asset = findAsset(NETWORKS[request.network].assets, request.asset);
  const account = remote?.address ?? request.to;
  const [whole = "0", fraction = "00"] = formatAmount(
    BigInt(request.amount.replace(".", "")),
    2,
    7,
  ).split(".");
  return (
    <section aria-label="Payment request" className="min-w-0">
      <p className="text-[16px] text-slate">
        {paid ? "Paid to " : "Pay "}
        <span className="font-medium text-ink">
          {request.merchantName ?? shortAddress(account)}
        </span>
      </p>
      <h1 className="tabular mt-4 text-[clamp(56px,9vw,92px)] leading-[0.95] font-medium tracking-[-0.055em] break-all">
        {whole}
        <span className="text-slate">.{fraction}</span>
      </h1>
      <p className="mt-3 text-[20px] text-slate">
        {assetCode(request.asset)}
        {remote && ` on ${remote.chain.name}`}
      </p>
      {asset?.note && <p className="mt-1 text-[14px] text-slate">{asset.note}</p>}
      <p className="mt-8 max-w-[36ch] text-[18px] leading-snug">{request.title}</p>
      <div className="mt-8 border-b border-line">
        <Facts
          rows={[
            { label: "Order", value: request.reference },
            {
              label: "Paid into",
              value: (
                <span className="font-mono text-[13px]" title={account}>
                  {shortAddress(account)}
                </span>
              ),
            },
            { label: "Valid until", value: dateTime(request.expiresAt) },
          ]}
        />
      </div>
    </section>
  );
}

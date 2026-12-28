"use client";

import { useEffect, useRef } from "react";
import { assetCode, formatAmount, type PaymentRequest } from "@totalis/core";
import { CheckoutHeader } from "@/components/site/header";
import { Facts } from "@/components/ui/disclosure";
import { TextButton } from "@/components/ui/button";
import { useCheckout } from "@/hooks/use-checkout";
import { dateTime, shortAddress } from "@/lib/format";
import type { PracticeProfile } from "@/lib/wallet";
import { ConnectStep } from "./connect-step";
import { Notice } from "../ui/notice";
import { ProgressStep } from "./progress-step";
import { ReceiptStep } from "./receipt-step";
import { ReviewStep } from "./review-step";

export function Checkout({
  request,
  token,
  practice,
  opener,
}: {
  request: PaymentRequest;
  token: string;
  practice: PracticeProfile | null;
  /** Origin of the shop that opened this checkout in a window, if any. */
  opener: string | null;
}) {
  const checkout = useCheckout(request, token);
  const { stage, wallet, receipt, network } = checkout;
  const started = useRef(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!practice || started.current || stage !== "connect") return;
    started.current = true;
    void checkout.practice(practice);
  }, [checkout, practice, stage]);

  useEffect(() => {
    if (!receipt || !opener || !window.opener) return;
    (window.opener as Window).postMessage(
      { type: "totalis:paid", requestId: receipt.requestId, hash: receipt.hash },
      opener,
    );
  }, [opener, receipt]);

  useEffect(() => {
    if (stage === "review" || stage === "paid") panel.current?.focus({ preventScroll: true });
  }, [stage]);

  return (
    <>
      <CheckoutHeader>
        {network.name === "testnet" && <span>Testnet</span>}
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
        <Invoice request={request} paid={stage === "paid"} />
        <section
          ref={panel}
          tabIndex={-1}
          aria-live="polite"
          className="self-start border border-line bg-white p-5 outline-none sm:p-8"
        >
          {stage === "expired" && (
            <Notice title="This payment request has expired">
              <p>
                Ask {request.merchantName ?? "the merchant"} for a new one. You were not charged.
              </p>
            </Notice>
          )}
          {stage === "blocked" && (
            <Notice title={`This account cannot receive ${assetCode(request.asset)} yet`}>
              <p>
                {request.merchantName ?? "The merchant"} has to add {assetCode(request.asset)} to
                their Stellar account first. You were not charged.
              </p>
            </Notice>
          )}
          {(stage === "connect" || stage === "connecting" || stage === "quoting") && (
            <ConnectStep checkout={checkout} autoPractice={practice !== null} />
          )}
          {stage === "review" && <ReviewStep checkout={checkout} request={request} />}
          {(stage === "signing" || stage === "submitting" || stage === "confirming") && (
            <ProgressStep checkout={checkout} />
          )}
          {stage === "paid" && receipt && (
            <ReceiptStep request={request} receipt={receipt} network={network} opener={opener} />
          )}
        </section>
      </main>
    </>
  );
}

function Invoice({ request, paid }: { request: PaymentRequest; paid: boolean }) {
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
          {request.merchantName ?? shortAddress(request.to)}
        </span>
      </p>
      <h1 className="tabular mt-4 text-[clamp(56px,9vw,92px)] leading-[0.95] font-medium tracking-[-0.055em] break-all">
        {whole}
        <span className="text-slate">.{fraction}</span>
      </h1>
      <p className="mt-3 text-[20px] text-slate">{assetCode(request.asset)}</p>
      <p className="mt-8 max-w-[36ch] text-[18px] leading-snug">{request.title}</p>
      <div className="mt-8 border-b border-line">
        <Facts
          rows={[
            { label: "Order", value: request.reference },
            {
              label: "Paid into",
              value: (
                <span className="font-mono text-[13px]" title={request.to}>
                  {shortAddress(request.to)}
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

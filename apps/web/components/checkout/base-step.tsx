"use client";

import type { PaymentRequest, RemoteChain } from "@totalis/core";
import { useBasePayment, type BasePayment } from "@/hooks/use-base-payment";
import type { Checkout } from "@/hooks/use-checkout";
import { fullMoney, money, shortAddress } from "@/lib/format";
import { baseProblem } from "@/lib/service";
import { Button, TextButton } from "../ui/button";
import { Facts } from "../ui/disclosure";
import { External } from "../ui/external";
import { Notice } from "../ui/notice";
import { Steps, type StepItem } from "../ui/steps";
import { ClosedNotice } from "./closed-notice";

/** Paying with USDC held on another chain. The merchant is still paid on Stellar. */
export function BaseStep({
  checkout,
  request,
  token,
  chain,
  onBack,
}: {
  checkout: Checkout;
  request: PaymentRequest;
  token: string;
  chain: RemoteChain;
  onBack: () => void;
}) {
  const payment = useBasePayment(request, token, chain, checkout.settle);
  const { stage, error, sent } = payment;
  const merchant = request.merchantName ?? "The merchant";
  const closed = checkout.service && baseProblem(checkout.service, request.amount);

  if (stage === "start" || stage === "connecting" || stage === "review") {
    return (
      <div>
        <h2 className="text-[26px] font-medium tracking-[-0.03em]">
          Pay with USDC on {chain.name}
        </h2>
        <p className="mt-2 max-w-[50ch] text-slate">
          {merchant} is paid on Stellar. Circle moves the USDC there, usually in under a minute.
        </p>
        {error && (
          <div className="mt-6">
            <Notice tone="alert">{error}</Notice>
          </div>
        )}
        {closed ? (
          <div className="mt-6">
            <ClosedNotice network={request.network} reason={closed} />
          </div>
        ) : stage === "review" ? (
          <Review payment={payment} request={request} chain={chain} />
        ) : (
          <Button
            tone="dark"
            mark="→"
            className="mt-7 w-full"
            disabled={stage === "connecting" || !checkout.service}
            onClick={() => void payment.connect()}
          >
            {stage === "connecting" ? "Waiting for your wallet" : "Choose your wallet"}
          </Button>
        )}
        <TextButton className="mt-6" onClick={onBack}>
          Use a Stellar wallet instead
        </TextButton>
      </div>
    );
  }

  const twice =
    payment.review !== null && payment.review.funds.allowance < payment.review.quote.burned;
  const signing = stage === "approving" || stage === "paying";
  const steps: StepItem[] = [
    ...(signing && twice
      ? [
          {
            label: "Allow Circle to take this amount",
            detail: "Approve in your wallet: 1 of 2. It covers this payment and nothing more.",
            state: stage === "approving" ? ("active" as const) : ("done" as const),
          },
        ]
      : []),
    {
      label: signing ? "Approve the payment" : `Sent from ${chain.name}`,
      detail: sent ? (
        <External href={`${chain.explorerUrl}/tx/${sent.hash}`}>
          Transaction {shortAddress(sent.hash)}
        </External>
      ) : (
        "Approve it in your wallet. After this it cannot be called back."
      ),
      state: stage === "approving" && twice ? "waiting" : signing ? "active" : "done",
    },
    {
      label: "Signed by Circle",
      detail:
        stage === "departed"
          ? `Circle checks that the USDC is gone from ${chain.name}. Usually under half a minute.`
          : "Circle has confirmed it.",
      state: signing ? "waiting" : stage === "departed" ? "active" : "done",
    },
    {
      label: "Received on Stellar",
      detail: "We send the last transaction and pay its fee.",
      state: stage === "attested" ? "active" : "waiting",
    },
  ];
  return (
    <div role="status" className="py-4">
      <h2 className="mb-6 text-[26px] font-medium tracking-[-0.03em]">
        {signing ? "Paying" : "On its way to Stellar"}
      </h2>
      <Steps items={steps} />
      {error && (
        <div className="mt-6">
          <Notice title="Still trying">{error}</Notice>
        </div>
      )}
      {!signing && (
        <p className="mt-5 max-w-[52ch] text-[14px] text-slate">
          {merchant} is not paid until Stellar confirms it. If you close this page the payment still
          carries on, and this link will show the receipt.
        </p>
      )}
    </div>
  );
}

function Review({
  payment: { wallet, review, pay },
  request,
  chain,
}: {
  payment: BasePayment;
  request: PaymentRequest;
  chain: RemoteChain;
}) {
  if (!wallet || !review) return null;
  const { quote, funds } = review;
  const short = funds.usdc < quote.burned;
  const problem = short
    ? `This wallet has ${money(funds.usdc, request.asset)} on ${chain.name} and the payment needs ${fullMoney(quote.burned, request.asset)}.`
    : funds.gas === 0n
      ? `This wallet has no ETH on ${chain.name}. It needs a little for the network fee.`
      : null;
  return (
    <>
      <div className="mt-6 border-b border-line">
        <Facts
          rows={[
            {
              label: "From",
              value: <span title={wallet.address}>{shortAddress(wallet.address)}</span>,
            },
            {
              label: "Arrives on Stellar",
              value: fullMoney(quote.burned - quote.fee, request.asset),
            },
            { label: "Circle's fee, at most", value: fullMoney(quote.fee, request.asset) },
            { label: "Leaves your wallet", value: fullMoney(quote.burned, request.asset) },
            { label: `${chain.name} network fee`, value: "Paid by you, in ETH" },
            { label: "Stellar network fee", value: "Covered for you" },
          ]}
        />
      </div>
      {problem ? (
        <div className="mt-6">
          <Notice>{problem}</Notice>
        </div>
      ) : (
        funds.allowance < quote.burned && (
          <p className="mt-5 text-[14px] text-slate">
            Your wallet will ask twice: once to let Circle take this exact amount, once to pay.
          </p>
        )
      )}
      {request.network === "mainnet" && (
        <p className="mt-5 text-[14px] text-alert">
          This is real money. Once it leaves {chain.name} it cannot be called back.
        </p>
      )}
      <Button
        tone="primary"
        mark="→"
        className="mt-6 w-full"
        disabled={problem !== null}
        onClick={() => void pay()}
      >
        Pay {fullMoney(quote.burned, request.asset)}
      </Button>
    </>
  );
}

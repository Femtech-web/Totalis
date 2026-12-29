"use client";

import { useState } from "react";
import {
  deliveryCall,
  type NetworkConfig,
  type PaymentRequest,
  type RemoteDestination,
  type RemoteReceipt,
} from "@totalis/core";
import { dateTime, errorMessage, exactMoney, shortAddress } from "@/lib/format";
import { connectEvm } from "@/lib/evm";
import { Button } from "../ui/button";
import { Disclosure, Facts } from "../ui/disclosure";
import { External } from "../ui/external";
import { Notice } from "../ui/notice";
import { Steps } from "../ui/steps";
import { ReturnButton } from "./return-button";

interface Props {
  request: PaymentRequest;
  delivery: RemoteReceipt;
  destination: RemoteDestination;
  network: NetworkConfig;
  opener: string | null;
}

/** The money has left the customer and is on its way. Not paid until the other chain says so. */
export function BridgingStep({ request, delivery, destination, network }: Props) {
  const { chain } = destination;
  const { stage, source } = delivery;
  const stuck = stage === "undelivered";
  return (
    <div role="status">
      <h2 className="text-[26px] font-medium tracking-[-0.03em]">
        {stuck ? `Not delivered to ${chain.name} yet` : `On its way to ${chain.name}`}
      </h2>
      <p className="mt-2 max-w-[52ch] text-slate">
        {stuck
          ? "The USDC left Stellar and Circle signed for it, but nobody has delivered it. It can only go to the merchant, and it does not expire."
          : `Your part is done. ${request.merchantName ?? "The merchant"} is not paid until ${chain.name} confirms it.`}
      </p>
      <div className="mt-6">
        <Steps
          items={[
            {
              label: "Left Stellar",
              detail: (
                <External href={`${network.explorerUrl}/tx/${source.hash}`}>
                  {exactMoney(source.burned, request.asset)}, transaction{" "}
                  {shortAddress(source.hash)}
                </External>
              ),
              state: "done",
            },
            {
              label: "Signed by Circle",
              detail:
                stage === "departed"
                  ? "Circle confirms the USDC is gone from Stellar before it creates any on the other side."
                  : "Circle has confirmed it.",
              state: stage === "departed" ? "active" : "done",
            },
            {
              label: `Received on ${chain.name}`,
              detail: stuck ? "Waiting for someone to deliver it." : "Usually within ten seconds.",
              state: stage === "departed" ? "waiting" : "active",
            },
          ]}
        />
      </div>
      {stuck && (
        <DeliverByHand
          request={request}
          delivery={delivery}
          destination={destination}
          network={network}
        />
      )}
      <p className="mt-5 text-[14px] text-slate">
        You can close this page. Opening the same link again shows where the payment is.
      </p>
    </div>
  );
}

function DeliverByHand({
  request,
  delivery,
  destination: { chain },
  network,
}: Omit<Props, "opener">) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const deliver = async () => {
    setError(null);
    setState("sending");
    try {
      await (await connectEvm(chain)).send(deliveryCall(network, request, delivery));
      setState("sent");
    } catch (cause) {
      setError(errorMessage(cause).replace(" Nothing was exchanged or paid.", ""));
      setState("idle");
    }
  };
  return (
    <div className="mt-6">
      <p className="max-w-[52ch] text-[14px] text-slate">
        Anyone can finish the delivery from an Ethereum wallet with a little ETH on {chain.name}. It
        cannot be redirected.
      </p>
      <Button
        tone="dark"
        className="mt-4"
        disabled={state !== "idle"}
        onClick={() => void deliver()}
      >
        {state === "sent" ? "Sent, waiting for confirmation" : "Deliver it now"}
      </Button>
      {error && (
        <div className="mt-4">
          <Notice tone="alert">{error}</Notice>
        </div>
      )}
    </div>
  );
}

export function RemoteReceiptStep({ request, delivery, destination, network, opener }: Props) {
  const { chain, address } = destination;
  const { source } = delivery;
  const arrived = delivery.destination;
  if (!arrived) return null;
  return (
    <div>
      <h2 className="text-[40px] leading-none font-medium tracking-[-0.045em]">Paid</h2>
      <p className="mt-3 text-slate">
        {request.merchantName ?? "The merchant"} received exactly{" "}
        <span className="text-ink">{exactMoney(arrived.received, request.asset)}</span> on{" "}
        {chain.name}.
      </p>
      <div className="mt-6 border-b border-line">
        <Facts
          rows={[
            { label: "Left Stellar", value: exactMoney(source.burned, request.asset) },
            {
              label: "Most Circle could keep for delivery",
              value: exactMoney(source.deliveryFee, request.asset),
            },
            {
              label: "Arrived at",
              value: (
                <span className="font-mono text-[13px]" title={address}>
                  {shortAddress(address)}
                </span>
              ),
            },
            { label: "Paid", value: dateTime(arrived.at) },
            {
              label: "On Stellar",
              value: (
                <External
                  href={`${network.explorerUrl}/tx/${source.hash}`}
                  className="font-mono text-[13px]"
                >
                  {shortAddress(source.hash)} ↗
                </External>
              ),
            },
            {
              label: `On ${chain.name}`,
              value: (
                <External
                  href={`${chain.explorerUrl}/tx/${arrived.hash}`}
                  className="font-mono text-[13px]"
                >
                  {shortAddress(arrived.hash)} ↗
                </External>
              ),
            },
          ]}
        />
      </div>
      <ReturnButton request={request} hash={source.hash} opener={opener} />
      <Disclosure summary="Check this receipt yourself" className="mt-3">
        <p className="text-[14px] text-slate">
          Both transactions carry this payment ID, so each can be matched to this request without
          asking us.{" "}
          {arrived.final
            ? `${chain.name} can no longer reverse it.`
            : `${chain.name} makes it irreversible after about 20 minutes. Merchants sending expensive goods can wait for that.`}
        </p>
        <p className="mt-2 font-mono text-[12px] break-all">{delivery.requestId}</p>
      </Disclosure>
    </div>
  );
}

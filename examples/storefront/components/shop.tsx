"use client";

import { useState } from "react";
import { openCheckout } from "@usetotalis/checkout/browser";
import type { Print } from "@/lib/catalogue";
import { PrintArt } from "./print-art";

type OrderState =
  | { step: "idle" }
  | { step: "paying" | "confirming"; print: string }
  | { step: "paid"; print: string; reference: string; received: string; hash: string }
  | { step: "problem"; print: string; message: string };

async function post<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? "The shop could not process this order.");
  return result;
}

export function Shop({ prints }: { prints: Print[] }) {
  const [order, setOrder] = useState<OrderState>({ step: "idle" });
  const busy = order.step === "paying" || order.step === "confirming";

  async function buy(print: Print) {
    setOrder({ step: "paying", print: print.id });
    try {
      const created = post<{ reference: string; token: string; url: string }>("/api/orders", {
        print: print.id,
      });
      const outcome = await openCheckout(created.then(({ url }) => url));
      const { reference, token } = await created;
      setOrder({ step: "confirming", print: print.id });
      const result = await post<{ status: string; received?: string; hash?: string }>(
        "/api/orders/confirm",
        { token, reference, hash: outcome.status === "paid" ? outcome.hash : undefined },
      );
      if (result.status === "paid") {
        setOrder({
          step: "paid",
          print: print.id,
          reference,
          received: result.received!,
          hash: result.hash!,
        });
      } else {
        setOrder({ step: "idle" });
      }
    } catch (error) {
      setOrder({
        step: "problem",
        print: print.id,
        message: error instanceof Error ? error.message : "Something went wrong.",
      });
    }
  }

  return (
    <ul className="mt-14 grid gap-x-10 gap-y-14 sm:grid-cols-3">
      {prints.map((print) => (
        <li key={print.id}>
          <PrintArt print={print} />
          <h2 className="mt-5 font-serif text-[24px] leading-tight">{print.title}</h2>
          <p className="text-[15px] text-dust">{print.edition}</p>
          <div aria-live="polite" className="mt-4">
            {order.step === "paid" && order.print === print.id ? (
              <div className="border-t-2 border-press pt-3 text-[15px]">
                <p className="font-medium">Paid. Your print is in the queue.</p>
                <p className="text-dust">
                  Order {order.reference}. We received {Number(order.received).toFixed(2)} USDC.{" "}
                  <a
                    className="underline underline-offset-4"
                    href={`https://stellar.expert/explorer/testnet/tx/${order.hash}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    See the payment
                  </a>
                </p>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void buy(print)}
                className="flex min-h-12 w-full items-center justify-between rounded-full bg-press px-6 text-stock transition-opacity hover:opacity-85 disabled:opacity-40"
              >
                <span>
                  {busy && order.print === print.id
                    ? order.step === "confirming"
                      ? "Confirming on Stellar"
                      : "Finish in the checkout window"
                    : "Buy this print"}
                </span>
                <span className="tabular-nums">{Number(print.price).toFixed(2)} USDC</span>
              </button>
            )}
            {order.step === "problem" && order.print === print.id && (
              <p role="alert" className="mt-3 text-[15px]">
                {order.message}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

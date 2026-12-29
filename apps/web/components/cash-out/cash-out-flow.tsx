"use client";

import { useState, type FormEvent } from "react";
import {
  assetCode,
  formatAmount,
  isFairPurchase,
  parseAmount,
  type CashOut,
  type NetworkName,
} from "@totalis/core";
import { useCashOut } from "@/hooks/use-cash-out";
import { dateTime, fullMoney, money, percent, shortAddress } from "@/lib/format";
import { MOST_LOSS, type NairaTerms } from "@/lib/payout";
import { Button, TextButton } from "../ui/button";
import { Facts } from "../ui/disclosure";
import { External } from "../ui/external";
import { Field, Input } from "../ui/field";
import { Notice } from "../ui/notice";
import { Steps } from "../ui/steps";

type State = ReturnType<typeof useCashOut>;

export function CashOutFlow({
  network,
  terms,
}: {
  network: NetworkName;
  /** Today's price, for a provider that is paid in its own token. */
  terms?: NairaTerms;
}) {
  const state = useCashOut(network);
  const { wallet, cashOut, error, unfinished, provider } = state;
  return (
    <section
      aria-live="polite"
      className="self-start border border-line bg-surface p-5 sm:p-8"
      aria-label="Cash out"
    >
      <p className="mb-6 inline-block border border-mist px-2 py-0.5 text-[13px] text-slate">
        {provider.sandbox ? "Sandbox · no bank is paid" : "Invited merchants · real money"}
      </p>
      {!wallet && <ConnectAccount state={state} />}
      {wallet && unfinished.length > 0 && <Unfinished state={state} />}
      {wallet && !cashOut && unfinished.length === 0 && <AmountForm state={state} terms={terms} />}
      {wallet && cashOut && <Progress state={state} cashOut={cashOut} />}
      {error && (
        <div className="mt-6">
          <Notice tone="alert">{error}</Notice>
        </div>
      )}
    </section>
  );
}

function ConnectAccount({ state: { anchor, busy, connect, provider } }: { state: State }) {
  const symbol = assetCode(provider.asset);
  return (
    <div>
      <h2 className="text-[26px] font-medium tracking-[-0.03em]">Which account holds the money?</h2>
      <p className="mt-2 max-w-[48ch] text-slate">
        Use the account your customers pay into.{" "}
        {provider.hubs ? `It can hold USDC, ${symbol} or both.` : `It has to hold ${symbol}.`}
      </p>
      <Button
        tone="dark"
        mark="→"
        className="mt-7 w-full"
        disabled={!anchor || busy !== null}
        onClick={() => void connect(false)}
      >
        Connect your Stellar wallet
      </Button>
      {provider.sandbox && (
        <Button
          tone="quiet"
          className="mt-3 w-full"
          disabled={!anchor || busy !== null}
          onClick={() => void connect(true)}
        >
          {busy === "connecting"
            ? "Opening an account"
            : "Practice with a shop account holding 10 USDC"}
        </Button>
      )}
    </div>
  );
}

function AmountForm({ state, terms }: { state: State; terms?: NairaTerms }) {
  const { anchor, wallet, funds, provider, busy, start } = state;
  const [amount, setAmount] = useState(provider.sandbox ? "5" : "10000");
  const symbol = assetCode(provider.asset);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void start(amount);
  };
  return (
    <form onSubmit={submit}>
      <h2 className="text-[26px] font-medium tracking-[-0.03em]">How much to cash out?</h2>
      <p className="mt-2 text-slate">
        {funds &&
          `${[
            (funds.token > 0n || !provider.hubs) && money(funds.token, provider.asset),
            provider.hubs && money(funds.usdc, state.network.circleUsdc),
          ]
            .filter(Boolean)
            .join(" and ")} available in `}
        <span className="font-mono text-[13px]">{shortAddress(wallet!.address)}</span>
      </p>
      <div className="mt-6">
        <Field
          label={provider.hubs ? "Amount in naira" : `Amount in ${symbol}`}
          htmlFor="cash-out-amount"
          hint={
            anchor?.minimum != null &&
            anchor.maximum != null &&
            `${provider.name} takes ${formatAmount(anchor.minimum, 0)} to ${formatAmount(anchor.maximum, 0)} ${symbol} at a time.`
          }
        >
          <Input
            id="cash-out-amount"
            required
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </Field>
      </div>
      <Button
        type="submit"
        tone="primary"
        mark="→"
        className="mt-7 w-full"
        disabled={busy !== null}
      >
        {busy === "signing-in"
          ? "Approve the sign-in in your wallet"
          : busy === "opening"
            ? "Opening the provider"
            : `Continue at ${provider.name}`}
      </Button>
      {terms?.cost != null && (
        <p className="mt-4 text-[14px] text-slate">
          {terms.smallest.toLocaleString("en")} NGN costs about {terms.cost.toFixed(2)} USDC now.
          You see the exact price before you approve it.
        </p>
      )}
      <p className="mt-3 text-[13px] text-slate">
        First you sign in to the provider with your wallet, then give it your bank details in its
        own window. Nothing is sent until you approve it here.
      </p>
    </form>
  );
}

function Unfinished({ state: { unfinished, provider, resume } }: { state: State }) {
  return (
    <div>
      <h2 className="text-[26px] font-medium tracking-[-0.03em]">
        You have an unfinished cash out
      </h2>
      <p className="mt-2 text-slate">Continue it, so the same money is not sent twice.</p>
      <ul className="mt-6 border-b border-line">
        {unfinished.map((item) => (
          <li
            key={item.id}
            className="flex items-center justify-between gap-6 border-t border-line py-4"
          >
            <span>
              <span className="block font-medium">
                {item.amountIn
                  ? fullMoney(parseAmount(item.amountIn), provider.asset)
                  : "Amount not set"}
              </span>
              <span className="block text-[14px] text-slate">{dateTime(item.startedAt)}</span>
            </span>
            <TextButton onClick={() => void resume(item)}>Continue</TextButton>
          </li>
        ))}
      </ul>
    </div>
  );
}

const currency = (asset: string | null) => asset?.replace("iso4217:", "") ?? "";

function Progress({ state, cashOut }: { state: State; cashOut: CashOut }) {
  const { provider, payment, bought, purchase, mustBuy, formUrl, busy, network } = state;
  const { buy, send, reset } = state;
  const { stage } = cashOut;
  const sent = payment !== null;
  const waiting = stage === "incomplete";
  const done = stage === "completed";
  const headline = done
    ? "Provider reports it paid"
    : stage === "returned"
      ? "The provider returned the money"
      : stage === "failed"
        ? "The provider stopped this cash out"
        : sent
          ? "Money sent, bank payment under way"
          : waiting
            ? "Give your bank details to the provider"
            : mustBuy
              ? `Buy the ${assetCode(provider.asset)}, then send it`
              : "Check it, then send";
  return (
    <div>
      <h2 className="text-[26px] font-medium tracking-[-0.03em]">{headline}</h2>
      <div className="mt-6">
        <Steps
          items={[
            {
              label: "Your details, on the provider's page",
              detail: waiting ? (
                <>
                  {provider.sandbox && "Use invented details here, and 1 to 10 USDC. "}
                  {formUrl && <External href={formUrl}>Open the page again</External>}
                </>
              ) : undefined,
              state: waiting ? "active" : "done",
            },
            ...(mustBuy || bought
              ? [
                  {
                    label: `${assetCode(provider.asset)}, bought with your USDC`,
                    detail: bought ? (
                      <External
                        href={`${network.explorerUrl}/tx/${bought}`}
                        className="font-mono text-[13px]"
                      >
                        {shortAddress(bought)} ↗
                      </External>
                    ) : (
                      "It arrives in your own account first."
                    ),
                    state: bought ? ("done" as const) : ("active" as const),
                  },
                ]
              : []),
            {
              label: `Your ${assetCode(provider.asset)}, from your wallet`,
              detail: sent ? (
                <External
                  href={`${network.explorerUrl}/tx/${payment}`}
                  className="font-mono text-[13px]"
                >
                  {shortAddress(payment)} ↗
                </External>
              ) : (
                "Sent only when you approve it below."
              ),
              state: sent || done ? "done" : waiting || mustBuy ? "waiting" : "active",
            },
            {
              label: "The bank payment, by the provider",
              detail: done
                ? `Reported complete ${cashOut.completedAt ? dateTime(cashOut.completedAt) : ""}.${provider.sandbox ? " This is a sandbox, so no bank was paid." : " Check your bank account too."}`
                : (stage === "processing" && cashOut.message) ||
                  "The provider decides when this is complete, not us.",
              state: done ? "done" : sent ? "active" : "waiting",
            },
          ]}
        />
      </div>
      {!waiting && cashOut.amountIn && (
        <div className="mt-6 border-b border-line">
          <Facts
            rows={[
              {
                label: sent ? "You sent" : "You send",
                value: fullMoney(parseAmount(cashOut.amountIn), provider.asset),
              },
              ...(cashOut.fee
                ? [
                    {
                      label: "Provider's fee",
                      value: `${cashOut.fee} ${assetCode(provider.asset)}`,
                    },
                  ]
                : []),
              ...(cashOut.amountOut
                ? [
                    {
                      label: "The bank account receives",
                      value: `${Number(cashOut.amountOut).toFixed(2)} ${currency(cashOut.amountOutAsset)}`,
                    },
                  ]
                : []),
              { label: "Provider's reference", value: cashOut.id.slice(0, 8) },
            ]}
          />
        </div>
      )}
      {stage === "ready" && !sent && mustBuy && (
        <div className="mt-6">
          {purchase ? (
            <Facts
              rows={[
                { label: "You buy", value: fullMoney(purchase.received, purchase.to) },
                { label: "Costs about", value: money(purchase.expected, purchase.from) },
                { label: "At most", value: money(purchase.limit, purchase.from) },
                { label: "Market cost, inside that price", value: percent(purchase.loss) },
              ]}
            />
          ) : (
            <p className="text-[14px] text-slate">Finding the best price</p>
          )}
          {purchase && !isFairPurchase(purchase) && (
            <Notice title="The market is too thin right now">
              We stop at {percent(MOST_LOSS, 0)}. The price is checked every 20 seconds, and nothing
              has been spent.
            </Notice>
          )}
          <Button
            tone="primary"
            mark="→"
            className="mt-7 min-h-14 w-full text-[17px]"
            disabled={busy !== null || !purchase || !isFairPurchase(purchase)}
            onClick={() => void buy()}
          >
            {busy === "buying"
              ? "Approve it in your wallet"
              : `Buy ${purchase ? fullMoney(purchase.received, purchase.to) : assetCode(provider.asset)}`}
          </Button>
        </div>
      )}
      {stage === "ready" && !sent && !mustBuy && (
        <Button
          tone="primary"
          mark="→"
          className="mt-7 min-h-14 w-full text-[17px]"
          disabled={busy !== null}
          onClick={() => void send()}
        >
          {busy === "sending"
            ? "Sending"
            : `Send ${fullMoney(parseAmount(cashOut.amountIn!), provider.asset)}`}
        </Button>
      )}
      {(done || stage === "failed" || stage === "returned") && (
        <Button tone="quiet" className="mt-7 w-full" onClick={reset}>
          Start another
        </Button>
      )}
      {stage === "failed" && (
        <p className="mt-3 text-[14px] text-slate">
          Contact {provider.name} with the reference above. If money was sent, only they can return
          it.
        </p>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import { decodeRequest } from "@totalis/core";
import { useLinkStatus } from "@/hooks/use-link-status";
import { exactMoney } from "@/lib/format";
import { useCanShare } from "@/hooks/use-can-share";
import { Button, ButtonLink } from "../ui/button";
import { Notice } from "../ui/notice";
import { LinkStatusLabel } from "./link-status";

const EVERY_MS = 4_000;

/** The finished link: send it, look at it as the customer will, and watch it being paid. */
export function LinkReady({ token, onAnother }: { token: string; onAnother: () => void }) {
  const status = useLinkStatus(token, EVERY_MS);
  const canShare = useCanShare();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { amount, asset, title } = decodeRequest(token);
  const path = `/pay/${token}`;
  const url = `${window.location.origin}${path}`;
  const paid = status === "paid";

  const copy = () =>
    void navigator.clipboard
      .writeText(url)
      .then(() => setCopied(true))
      .catch(() => setError("Your browser blocked copying. Select the link instead."));

  return (
    <div className="border border-line bg-surface p-5 sm:p-8">
      <h2 className="text-[26px] font-medium tracking-[-0.03em]">
        {paid ? "You have been paid" : "Your payment link is ready"}
      </h2>
      <p className="mt-2 text-slate">
        {exactMoney(amount, asset)} for {title}.{" "}
        {paid
          ? "The money is in your account."
          : "Send it to whoever is paying. The money goes straight to your account."}
      </p>
      <p className="mt-6 max-h-32 overflow-y-auto border border-line bg-wash p-4 font-mono text-[13px] break-all">
        {url}
      </p>
      <p aria-live="polite" className="mt-4">
        <LinkStatusLabel status={status} />
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button tone="dark" onClick={copy}>
          {copied ? "Copied" : "Copy link"}
        </Button>
        {canShare && (
          <Button
            tone="quiet"
            onClick={() => void navigator.share({ title, url }).catch(() => undefined)}
          >
            Share
          </Button>
        )}
        <ButtonLink href={path} tone="quiet" mark="→">
          {paid ? "See the receipt" : "Open as the customer"}
        </ButtonLink>
        <Button tone="quiet" onClick={onAnother}>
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

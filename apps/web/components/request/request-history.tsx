"use client";

import Link from "next/link";
import { useState } from "react";
import { decodeRequest, type NetworkName } from "@totalis/core";
import { useLinkStatus } from "@/hooks/use-link-status";
import { dateTime, exactMoney } from "@/lib/format";
import { forgetRequest, useSavedRequests, type SavedRequest } from "@/lib/requests";
import { TextButton } from "../ui/button";
import { LinkStatusLabel } from "./link-status";

const EVERY_MS = 30_000;
const SHOWN = 5;

export function RequestHistory({ network }: { network: NetworkName }) {
  const saved = useSavedRequests(network);
  const [all, setAll] = useState(false);
  if (saved.length === 0) return null;
  return (
    <section aria-labelledby="your-links" className="mt-12">
      <h2 id="your-links" className="text-[20px] font-medium tracking-[-0.02em]">
        Links you made
      </h2>
      <p className="mt-1 text-[14px] text-slate">
        Kept in this browser only. Removing one here does not cancel it.
      </p>
      <ul className="mt-5 border-b border-line">
        {(all ? saved : saved.slice(0, SHOWN)).map((item) => (
          <Item key={item.token} item={item} />
        ))}
      </ul>
      {!all && saved.length > SHOWN && (
        <TextButton className="mt-3 min-h-11" onClick={() => setAll(true)}>
          Show all {saved.length}
        </TextButton>
      )}
    </section>
  );
}

function Item({ item: { token, createdAt } }: { item: SavedRequest }) {
  const status = useLinkStatus(token, EVERY_MS);
  const [copied, setCopied] = useState(false);
  const { amount, asset, title } = decodeRequest(token);
  const path = `/pay/${token}`;
  return (
    <li className="border-t border-line py-4">
      <div className="flex justify-between gap-6">
        <span className="min-w-0">
          <span className="tabular block font-medium">{exactMoney(amount, asset)}</span>
          <span className="block truncate text-[14px] text-slate">{title}</span>
        </span>
        <LinkStatusLabel status={status} />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-5 text-[14px] text-slate">
        <span>{dateTime(createdAt / 1000)}</span>
        <Link
          href={path}
          prefetch={false}
          className="flex min-h-11 items-center text-link underline decoration-mist underline-offset-4 hover:decoration-link"
        >
          {status === "paid" ? "Receipt" : "Open"}
        </Link>
        {status !== "paid" && status !== "expired" && (
          <TextButton
            className="min-h-11"
            onClick={() =>
              void navigator.clipboard
                .writeText(`${window.location.origin}${path}`)
                .then(() => setCopied(true))
                .catch(() => undefined)
            }
          >
            {copied ? "Copied" : "Copy"}
          </TextButton>
        )}
        <TextButton
          className="min-h-11"
          aria-label={`Remove ${title} from this list`}
          onClick={() => forgetRequest(token)}
        >
          Remove
        </TextButton>
      </div>
    </li>
  );
}

"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import type { NetworkName } from "@totalis/core";
import { setNetwork, useNetwork } from "@/lib/network";
import { loadService, type ServiceStatus } from "@/lib/service";
import { TextLink } from "./text-link";

const CHOICES: { name: NetworkName; label: string }[] = [
  { name: "testnet", label: "Testnet" },
  { name: "mainnet", label: "Mainnet" },
];

export function NetworkSwitch({ className = "" }: { className?: string }) {
  const network = useNetwork();
  const group = useId();
  return (
    <fieldset className={`border border-mist p-[3px] text-[13px] ${className}`}>
      <legend className="sr-only">Network</legend>
      {CHOICES.map(({ name, label }) => (
        <label
          key={name}
          className="flex min-h-9 items-center px-3 text-slate transition-colors hover:text-ink has-checked:bg-ink has-checked:text-on-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-link lg:min-h-8"
        >
          <input
            type="radio"
            name={group}
            value={name}
            checked={network === name}
            onChange={() => setNetwork(name)}
            className="sr-only"
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

/** Whether payments are open on the chosen network. Null while it is being asked. */
export function useService(): ServiceStatus | null {
  const network = useNetwork();
  const [service, setService] = useState<ServiceStatus | null>(null);
  useEffect(() => {
    let active = true;
    void loadService(network).then((status) => active && setService(status));
    return () => {
      active = false;
    };
  }, [network]);
  return service?.network === network ? service : null;
}

/** Says what the chosen network means. Louder when real money can move. */
export function NetworkLine() {
  const network = useNetwork();
  const service = useService();
  if (network === "testnet") {
    return <p className="text-slate lg:hidden">Test money, no value</p>;
  }
  const pilot = service?.closed === null ? service.pilot : null;
  const fromBase = service?.base.closed === null;
  const open = pilot !== null || fromBase;
  const most = Number(pilot?.maximum ?? service?.base.maximum);
  return (
    <p className={open ? "text-alert" : "text-slate"}>
      <span className={`font-medium ${open ? "" : "text-ink"}`}>
        <span className="lg:hidden">Real assets. </span>
        <span className="max-lg:hidden">
          You are looking at mainnet: real assets, live prices.{" "}
        </span>
      </span>
      {open
        ? `${fromBase ? "Anyone on Base" : "Invited accounts"} can pay up to ${most} USDC of real money.`
        : "Payments are closed."}
    </p>
  );
}

export function UseNetwork({ name, children }: { name: NetworkName; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => {
        setNetwork(name);
        window.scrollTo({ top: 0 });
      }}
      className="min-h-11 text-link underline decoration-mist underline-offset-4 hover:decoration-link"
    >
      {children}
    </button>
  );
}

/** For a link that only makes sense on one network. */
export function NetworkLink({
  name,
  href,
  children,
}: {
  name: NetworkName;
  href: string;
  children: ReactNode;
}) {
  return (
    <TextLink href={href} onClick={() => setNetwork(name)}>
      {children}
    </TextLink>
  );
}

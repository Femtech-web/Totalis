"use client";

import { useState } from "react";
import { NETWORKS } from "@totalis/core";
import { useNetwork } from "@/lib/network";
import { saveRequest } from "@/lib/requests";
import { UseNetwork, useService } from "../site/network";
import { Notice } from "../ui/notice";
import { LinkReady } from "./link-ready";
import { RequestForm, type Samples } from "./request-form";
import { RequestHistory } from "./request-history";

export function RequestPanel({ samples }: { samples: Samples }) {
  const network = useNetwork();
  const service = useService();
  const [created, setCreated] = useState<{ network: string; token: string } | null>(null);
  const token = created?.network === network ? created.token : null;
  const pilot = service?.closed === null ? service.pilot : null;

  const onCreated = (next: string) => {
    saveRequest(next);
    setCreated({ network, token: next });
  };

  return (
    <div>
      {token ? (
        <LinkReady key={token} token={token} onAnother={() => setCreated(null)} />
      ) : network === "testnet" ? (
        <RequestForm
          key={network}
          network={NETWORKS.testnet}
          samples={samples}
          onCreated={onCreated}
        />
      ) : pilot ? (
        <RequestForm key={network} network={NETWORKS.mainnet} pilot={pilot} onCreated={onCreated} />
      ) : (
        <div className="space-y-5 border border-line bg-surface p-5 sm:p-8">
          <Notice
            title={service ? "Mainnet payments are closed" : "Asking whether mainnet is open"}
          >
            {service &&
              "Nobody can pay a mainnet link right now, so we do not make them. When it opens, only invited accounts can pay, up to 5 USDC at a time."}
          </Notice>
          {service && <UseNetwork name="testnet">Request a payment on testnet instead</UseNetwork>}
        </div>
      )}
      <RequestHistory network={network} />
    </div>
  );
}

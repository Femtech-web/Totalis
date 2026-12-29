import type { Metadata } from "next";
import { Suspense } from "react";
import {
  assetCode,
  assetIssuer,
  formatAmount,
  NETWORKS,
  ONE,
  type NetworkName,
  type SupportedAsset,
} from "@totalis/core";
import { SiteFooter, SiteHeader } from "@/components/site/header";
import { UseNetwork } from "@/components/site/network";
import { OnNetwork } from "@/components/site/on-network";
import { HEADING, PageIntro, SECTION, SHELL } from "@/components/site/page";
import { Notice } from "@/components/ui/notice";
import { External } from "@/components/ui/external";
import { percent, shortAddress } from "@/lib/format";
import { cached } from "@/server/cached";
import { loadAssetStatus, SAMPLE, type AssetStatus } from "@/server/assets";

export const metadata: Metadata = {
  title: "Assets",
  description:
    "Which Stellar assets can fund a payment right now, which can back a loan, and which cannot.",
};
export const revalidate = 60;

export default function AssetsPage() {
  return (
    <>
      <SiteHeader />
      <main className={SHELL}>
        <PageIntro
          title={
            <>
              Listed is not
              <br />
              <span className="text-slate">the same as spendable.</span>
            </>
          }
        >
          An asset can pay only while someone will buy it at a fair price. This page asks the live
          market the question our checkout asks, once a minute.
        </PageIntro>
        <Suspense
          fallback={<p className="mt-16 text-slate">Asking the market about each asset…</p>}
        >
          <OnNetwork name="testnet">
            <Live network="testnet" />
          </OnNetwork>
          <OnNetwork name="mainnet">
            <Live network="mainnet" />
          </OnNetwork>
        </Suspense>
        <Recognised />
        <section className={SECTION} aria-labelledby="copies">
          <h2 id="copies" className={HEADING}>
            Copies are common
          </h2>
          <p className="mt-4 max-w-[62ch] text-slate">
            Anyone can issue a Stellar asset called USDC, TSLA or NVDA, and many have. Every token
            named after a single company&apos;s shares that we found on mainnet came from an issuer
            we could not verify, some using look-alike domains. Totalis matches the issuer&apos;s
            account, never the name, so a copy counts for nothing at checkout.
          </p>
          <p className="mt-4 max-w-[62ch] text-slate">
            A tokenized fund is a claim on its issuer. It is not the underlying bond or share, and
            holding one gives no vote or direct ownership.
          </p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

const INVESTMENTS: Record<NetworkName, string> = {
  mainnet:
    "A customer has to agree before any of these is sold, every time. Borrowing against one is a separate choice, and depends on a lending pool that is open.",
  testnet:
    "TBILL and SHARE are stand-ins we issue, so you can try this. SHARE has an issuer that approves every holder, as real share funds do. The rest are Etherfuse's own sandbox tokens, at prices that mean nothing. A customer still has to agree before any is sold.",
};

async function Live({ network }: { network: NetworkName }) {
  let status: { assets: AssetStatus[]; at: number };
  try {
    status = await cached(`assets:${network}`, 60, async () => ({
      assets: await loadAssetStatus(network),
      at: Date.now(),
    }));
  } catch {
    return (
      <div className="mt-16">
        <Notice tone="alert" title="Live prices are not available">
          Stellar&apos;s market data did not answer. Reload in a minute.
        </Notice>
      </div>
    );
  }
  const { assets, at } = status;
  const securities = assets.filter(({ asset }) => asset.kind === "tokenized-security");
  const money = assets.filter(({ asset }) => asset.kind !== "tokenized-security");
  const checked = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(at);
  return (
    <>
      {network === "testnet" && (
        <div className="mt-12 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 border border-line bg-surface px-5 py-3">
          <p className="max-w-[62ch]">
            These are test assets, worth nothing. The real ones trade on mainnet.
          </p>
          <UseNetwork name="mainnet">See what real assets can pay now</UseNetwork>
        </div>
      )}
      <Group
        network={network}
        id={`${network}-investments`}
        title="Tokenized investments"
        intro={INVESTMENTS[network]}
        items={securities}
      />
      <Group
        network={network}
        id={`${network}-money`}
        title="Money and other tokens"
        intro="Used without a separate question, because they are held to be spent."
        items={money}
      />
      <p className="mt-6 text-[14px] text-slate">
        Checked {checked} UTC on Stellar {network}. A route that loses more than 3% is refused.{" "}
        {network === "mainnet"
          ? "These are prices, not offers. Paying from a mainnet wallet is limited to invited accounts."
          : "Testnet prices are invented."}
      </p>
    </>
  );
}

function Group({
  network,
  id,
  title,
  intro,
  items,
}: {
  network: NetworkName;
  id: string;
  title: string;
  intro: string;
  items: AssetStatus[];
}) {
  return (
    <section className={SECTION} aria-labelledby={id}>
      <h2 id={id} className={HEADING}>
        {title}
      </h2>
      <p className="mt-4 max-w-[62ch] text-slate">{intro}</p>
      <div className="mt-10 overflow-x-auto">
        <table className="w-full min-w-[720px] border-b border-line text-left align-top">
          <thead className="text-[13px] text-slate">
            <tr>
              <th className="w-[38%] pb-3 font-normal">Asset</th>
              <th className="w-[34%] pr-8 pb-3 font-normal">Can it pay 5 USDC now?</th>
              <th className="pb-3 font-normal">Can it back a loan?</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.asset.id} className="border-t border-line align-top">
                <th scope="row" className="py-5 pr-8 font-normal">
                  <span className="block text-[18px] font-medium">{item.asset.code}</span>
                  <Description asset={item.asset} network={network} />
                </th>
                <td className="py-5 pr-8">
                  <Spend item={item} />
                </td>
                <td className="py-5">
                  <Collateral item={item} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Description({ asset, network }: { asset: SupportedAsset; network: NetworkName }) {
  const issuer = assetIssuer(asset.id);
  return (
    <span className="mt-1 block max-w-[44ch] space-y-1 text-[14px] text-slate">
      <span className="block">{asset.represents ?? asset.name}</span>
      {asset.restricted && <span className="block">{asset.restricted}</span>}
      {asset.note && <span className="block">{asset.note}</span>}
      {issuer && (
        <External
          href={`${NETWORKS[network].explorerUrl}/asset/${assetCode(asset.id)}-${issuer}`}
          className="font-mono text-[12px]"
        >
          {shortAddress(issuer)}
        </External>
      )}
    </span>
  );
}

function Answer({ on, title, detail }: { on: boolean; title: string; detail: string }) {
  return (
    <span className="grid grid-cols-[10px_1fr] gap-x-3">
      <span
        aria-hidden="true"
        className={`mt-[7px] size-2.5 ${on ? "bg-ink" : "border border-steel"}`}
      />
      <span>
        <span className="tabular block font-medium">{title}</span>
        <span className="tabular block max-w-[34ch] text-[14px] text-slate">{detail}</span>
      </span>
    </span>
  );
}

function Spend({ item: { asset, cost, depth, priced } }: { item: AssetStatus }) {
  if (cost !== null) {
    const direct = cost === SAMPLE && asset.kind === "stablecoin";
    return (
      <Answer
        on
        title={direct ? "Yes, directly" : `Yes, for ${formatAmount(cost, 2, 4)} ${asset.code}`}
        detail={
          direct
            ? "Nothing to convert."
            : `One payment could reach about ${formatAmount(depth).split(".")[0]} USDC at a fair price.`
        }
      />
    );
  }
  if (depth > ONE / 100n) {
    return (
      <Answer
        on={false}
        title="No"
        detail={`Buyers at a fair price would take only ${formatAmount(depth)} USDC worth.`}
      />
    );
  }
  return (
    <Answer
      on={false}
      title="No"
      detail={
        priced
          ? "The only buyers offer far below its value."
          : asset.restricted
            ? "Nobody is buying it on Stellar's market. Holders redeem it with the issuer."
            : "Nobody is buying it on Stellar's market."
      }
    />
  );
}

function Collateral({ item: { collateral } }: { item: AssetStatus }) {
  const [best] = collateral;
  if (!best) return <Answer on={false} title="No" detail="No pool we use accepts it." />;
  const open = collateral.find((pool) => pool.open);
  if (open) {
    return (
      <Answer
        on
        title={`Up to ${percent(open.factor, 0)} of its value`}
        detail={`At ${open.pool}, which is lending.`}
      />
    );
  }
  return (
    <Answer
      on={false}
      title="Not today"
      detail={`${collateral.map(({ pool }) => pool).join(" and ")} accept${collateral.length === 1 ? "s" : ""} it, but ${collateral.length === 1 ? "is" : "are"} not lending.`}
    />
  );
}

function Recognised() {
  return (
    <section className={SECTION} aria-labelledby="recognised">
      <h2 id="recognised" className={HEADING}>
        Real, but not for checkout
      </h2>
      <dl className="mt-10 grid gap-x-16 gap-y-10 md:grid-cols-2">
        <div>
          <dt className="text-[20px] font-medium tracking-[-0.02em]">Tokenized Nasdaq 100 fund</dt>
          <dd className="mt-2 text-slate">
            Janus Henderson and Centrifuge launched JQQQ on Stellar in October 2026 for professional
            investors outside the United States. We found no public market or confirmed contract
            address to build on, so Totalis does not list it.{" "}
            <External href="https://cointelegraph.com/news/janus-henderson-centrifuge-launch-tokenized-nasdaq-100-fund-on-stellar">
              Read the announcement
            </External>
          </dd>
        </div>
        <div>
          <dt className="text-[20px] font-medium tracking-[-0.02em]">Tokenized US shares</dt>
          <dd className="mt-2 text-slate">
            DTCC, which holds most US securities, plans to bring tokenized shares to Stellar in the
            first half of 2027. We will list them if they arrive with buyers.{" "}
            <External href="https://www.coindesk.com/business/2026/05/27/dtcc-plans-to-bring-tokenized-assets-to-stellar-in-latest-wall-street-blockchain-push">
              Read the report
            </External>
          </dd>
        </div>
        <div>
          <dt className="text-[20px] font-medium tracking-[-0.02em]">Approved-holder funds</dt>
          <dd className="mt-2 text-slate">
            BENJI and WisdomTree&apos;s share funds, SPXU, TECH and EQTY, are genuine. They move
            only between holders their issuer has approved, and are redeemed through the issuer.
            They are listed above so a wallet&apos;s holdings are explained, not because they can be
            spent.
          </dd>
        </div>
        <div>
          <dt className="text-[20px] font-medium tracking-[-0.02em]">Selling or borrowing</dt>
          <dd className="mt-2 text-slate">
            Selling ends your claim on the part you sell. Borrowing keeps it, and adds a debt that
            can cost you the asset if its price falls. Checkout never picks either for you.
          </dd>
        </div>
      </dl>
    </section>
  );
}

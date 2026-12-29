import {
  assetCode,
  formatAmount,
  isRemote,
  parseAmount,
  parseRemoteAccount,
  type NetworkConfig,
  type PaymentReceipt,
  type PaymentRequest,
} from "@totalis/core";
import { dateTime, exactMoney, shortAddress } from "@/lib/format";
import { Disclosure, Facts } from "../ui/disclosure";
import { External } from "../ui/external";
import { FundBar } from "../ui/fund-bar";
import { ReturnButton } from "./return-button";

export function ReceiptStep({
  request,
  receipt,
  network,
  opener,
}: {
  request: PaymentRequest;
  receipt: PaymentReceipt;
  network: NetworkConfig;
  opener: string | null;
}) {
  const borrowed = receipt.legs
    .filter((leg) => leg.asset === "credit")
    .reduce((sum, leg) => sum + parseAmount(leg.delivered), 0n);
  const origin = isRemote(receipt.payer)
    ? parseRemoteAccount(network.bridge.chains, receipt.payer)
    : null;
  const sponsored = receipt.feePaidBy !== receipt.payer;

  return (
    <div>
      <h2 className="text-[40px] leading-none font-medium tracking-[-0.045em]">Paid</h2>
      <p className="mt-3 text-slate">
        {request.merchantName ?? "The merchant"} received exactly{" "}
        <span className="text-ink">{exactMoney(receipt.received, request.asset)}</span>.
      </p>
      <div className="mt-6">
        <FundBar
          animate={false}
          height="h-10"
          total={Number(receipt.received)}
          segments={receipt.legs.map((leg, index) => ({
            key: `${leg.asset}-${index}`,
            label: leg.asset === "credit" ? "Borrowed" : assetCode(leg.asset),
            weight: Number(leg.delivered),
            tone: index,
            credit: leg.asset === "credit",
          }))}
        />
      </div>
      <div className="mt-6 border-b border-line">
        <Facts
          rows={[
            ...receipt.legs.map((leg) => ({
              label:
                leg.asset === "credit"
                  ? "Borrowed from Blend"
                  : receipt.method === "bridge"
                    ? `Sent from ${origin?.chain.name}`
                    : `${assetCode(leg.asset)} spent`,
              value: exactMoney(leg.spent, leg.asset === "credit" ? request.asset : leg.asset),
            })),
            ...receipt.locked.map((item) => ({
              label: "Locked as collateral",
              value: exactMoney(item.amount, item.asset),
            })),
            ...(origin ? [{ label: "Paid by", value: shortAddress(origin.address) }] : []),
            {
              label: origin ? "Stellar network fee" : "Network fee",
              value: sponsored
                ? "Covered for you"
                : `${formatAmount(parseAmount(receipt.feeCharged), 2, 7)} XLM`,
            },
            { label: "Paid", value: dateTime(receipt.paidAt) },
            {
              label: "Transaction",
              value: (
                <External
                  href={`${network.explorerUrl}/tx/${receipt.hash}`}
                  className="font-mono text-[13px]"
                >
                  {shortAddress(receipt.hash)} ↗
                </External>
              ),
            },
          ]}
        />
      </div>
      {borrowed > 0n && (
        <p className="mt-5 text-[14px] text-graphite">
          You owe Blend {formatAmount(borrowed)} {assetCode(request.asset)} plus interest. Your
          collateral unlocks when you repay it in{" "}
          <External href="https://testnet.blend.capital">Blend</External>.
        </p>
      )}
      <ReturnButton request={request} hash={receipt.hash} opener={opener} />
      <Disclosure summary="Check this receipt yourself" className="mt-3">
        <p className="text-[14px] text-slate">
          This page read the result from Stellar, not from our records. We keep none. The
          transaction carries this payment ID, which is a hash of the merchant, asset, amount and
          order, so it can only match this request.
        </p>
        <p className="mt-2 font-mono text-[12px] break-all">{receipt.requestId}</p>
      </Disclosure>
    </div>
  );
}

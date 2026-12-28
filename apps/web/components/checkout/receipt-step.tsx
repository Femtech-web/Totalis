import {
  assetCode,
  formatAmount,
  parseAmount,
  type NetworkConfig,
  type PaymentReceipt,
  type PaymentRequest,
} from "@totalis/core";
import { dateTime, exactMoney, shortAddress } from "@/lib/format";
import { Disclosure, Facts } from "../ui/disclosure";
import { FundBar } from "../ui/fund-bar";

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
  const sponsored = receipt.feePaidBy !== receipt.payer;
  const back = returnAddress(request, receipt);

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
                leg.asset === "credit" ? "Borrowed from Blend" : `${assetCode(leg.asset)} spent`,
              value: exactMoney(leg.spent, leg.asset === "credit" ? request.asset : leg.asset),
            })),
            ...receipt.locked.map((item) => ({
              label: "Locked as collateral",
              value: exactMoney(item.amount, item.asset),
            })),
            {
              label: "Network fee",
              value: sponsored
                ? "Covered for you"
                : `${formatAmount(parseAmount(receipt.feeCharged), 2, 7)} XLM`,
            },
            { label: "Paid", value: dateTime(receipt.paidAt) },
            {
              label: "Transaction",
              value: (
                <a
                  href={`${network.explorerUrl}/tx/${receipt.hash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[13px] text-blue underline decoration-mist underline-offset-4 hover:decoration-blue"
                >
                  {shortAddress(receipt.hash)} ↗
                </a>
              ),
            },
          ]}
        />
      </div>
      {borrowed > 0n && (
        <p className="mt-5 text-[14px] text-graphite">
          You owe Blend {formatAmount(borrowed)} {assetCode(request.asset)} plus interest. Your
          collateral unlocks when you repay it in{" "}
          <a
            href="https://testnet.blend.capital"
            target="_blank"
            rel="noreferrer"
            className="text-blue underline decoration-mist underline-offset-4 hover:decoration-blue"
          >
            Blend
          </a>
          .
        </p>
      )}
      {(back || opener) && (
        <button
          type="button"
          onClick={() => (opener && window.opener ? window.close() : (location.href = back!))}
          className="mt-7 flex min-h-12 w-full items-center justify-between border border-ink bg-ink px-5 text-white transition-colors hover:bg-graphite"
        >
          Return to {request.merchantName ?? "the shop"} <span aria-hidden="true">→</span>
        </button>
      )}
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

function returnAddress(request: PaymentRequest, receipt: PaymentReceipt): string | null {
  if (!request.returnUrl) return null;
  const url = new URL(request.returnUrl);
  url.searchParams.set("totalis_tx", receipt.hash);
  return url.toString();
}

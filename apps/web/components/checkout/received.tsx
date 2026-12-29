import { parseAmount, toDecimal, type PaymentRequest } from "@totalis/core";
import { exactMoney } from "@/lib/format";

/** What the merchant got. Circle hands over any part of its fee it did not use, so it can be more. */
export function Received({
  request,
  amount,
  chain,
}: {
  request: PaymentRequest;
  amount: string;
  /** Named when the merchant was not paid on Stellar. */
  chain?: string;
}) {
  const extra = parseAmount(amount) - parseAmount(request.amount);
  const asked = <span className="text-ink">{exactMoney(request.amount, request.asset)}</span>;
  const where = chain && ` on ${chain}`;
  if (extra <= 0n) {
    return (
      <>
        received exactly {asked}
        {where}
      </>
    );
  }
  return (
    <>
      received the full {asked}
      {where}, plus {exactMoney(toDecimal(extra), request.asset)} that Circle did not need for its
      fee
    </>
  );
}

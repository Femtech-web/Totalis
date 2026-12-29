import type { PaymentRequest } from "@totalis/core";

export function ReturnButton({
  request,
  hash,
  opener,
}: {
  request: PaymentRequest;
  hash: string;
  opener: string | null;
}) {
  const back = returnAddress(request, hash);
  if (!back && !opener) return null;
  return (
    <button
      type="button"
      onClick={() => (opener && window.opener ? window.close() : (location.href = back!))}
      className="mt-7 flex min-h-12 w-full items-center justify-between border border-ink bg-ink px-5 text-on-ink transition-colors hover:bg-graphite"
    >
      Return to {request.merchantName ?? "the shop"} <span aria-hidden="true">→</span>
    </button>
  );
}

function returnAddress(request: PaymentRequest, hash: string): string | null {
  if (!request.returnUrl) return null;
  const url = new URL(request.returnUrl);
  url.searchParams.set("totalis_tx", hash);
  return url.toString();
}

export interface CheckoutPaid {
  status: "paid";
  requestId: string;
  hash: string;
}
export type CheckoutOutcome = CheckoutPaid | { status: "closed" };

const WIDTH = 520;
const HEIGHT = 820;

/**
 * Opens the hosted checkout in its own window and resolves when it is paid or closed.
 *
 * A window rather than a frame: wallet extensions do not run reliably inside other sites' frames,
 * and customers can see whose page they are approving a payment on.
 *
 * Call it directly from a click handler. If your server still has to create the payment, pass the
 * promise of its URL: browsers only allow a window that opens during the click itself.
 *
 * The result is a hint for your interface. Confirm the order on your server.
 */
export async function openCheckout(url: string | PromiseLike<string>): Promise<CheckoutOutcome> {
  const left = window.screenX + Math.max(0, (window.outerWidth - WIDTH) / 2);
  const top = window.screenY + Math.max(0, (window.outerHeight - HEIGHT) / 3);
  const popup = window.open(
    "about:blank",
    "totalis-checkout",
    `popup,width=${WIDTH},height=${HEIGHT},left=${left},top=${top}`,
  );
  let target: URL;
  try {
    target = new URL(await url);
  } catch (error) {
    popup?.close();
    throw error;
  }
  if (!popup) {
    window.location.assign(target);
    return new Promise(() => undefined);
  }
  target.searchParams.set("opener", window.location.origin);
  if (!popup.closed) popup.location.replace(target);
  popup.focus();

  return new Promise((resolve) => {
    let paid: CheckoutPaid | null = null;
    const finish = (outcome: CheckoutOutcome) => {
      window.removeEventListener("message", receive);
      clearInterval(watcher);
      resolve(outcome);
    };
    const receive = (event: MessageEvent) => {
      if (event.origin !== target.origin || event.source !== popup) return;
      const data = event.data as { type?: string; requestId?: string; hash?: string } | null;
      if (data?.type !== "totalis:paid" || !data.requestId || !data.hash) return;
      paid = { status: "paid", requestId: data.requestId, hash: data.hash };
      finish(paid);
    };
    const watcher = setInterval(() => {
      if (popup.closed) finish(paid ?? { status: "closed" });
    }, 400);
    window.addEventListener("message", receive);
  });
}

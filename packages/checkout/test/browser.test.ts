import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openCheckout } from "../src/browser";

const checkout = "https://totalis.example/pay/abc";
let popup: {
  closed: boolean;
  close: () => void;
  focus: () => void;
  location: { replace: ReturnType<typeof vi.fn> };
};
let listeners: Set<(event: unknown) => void>;
let open: ReturnType<typeof vi.fn>;

beforeEach(() => {
  listeners = new Set();
  popup = {
    closed: false,
    close: () => (popup.closed = true),
    focus: () => undefined,
    location: { replace: vi.fn() },
  };
  open = vi.fn(() => popup);
  vi.stubGlobal("window", {
    screenX: 0,
    screenY: 0,
    outerWidth: 1_000,
    outerHeight: 1_000,
    location: { origin: "https://shop.example", assign: vi.fn() },
    open,
    addEventListener: (_: string, listener: (event: unknown) => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: (event: unknown) => void) =>
      listeners.delete(listener),
  });
});
afterEach(() => vi.unstubAllGlobals());

const message = (origin: string, data: object, source: unknown = popup) =>
  listeners.forEach((listener) => listener({ origin, data, source }));
const paid = { type: "totalis:paid", requestId: "id", hash: "hash" };

describe("opening the checkout", () => {
  it("opens the window during the click, before the payment exists", async () => {
    let created!: (url: string) => void;
    const outcome = openCheckout(new Promise<string>((resolve) => (created = resolve)));
    expect(open).toHaveBeenCalledOnce();
    created(checkout);
    await vi.waitFor(() => expect(listeners.size).toBe(1));
    expect(String(popup.location.replace.mock.calls[0]![0])).toBe(
      `${checkout}?opener=https%3A%2F%2Fshop.example`,
    );
    message("https://totalis.example", paid);
    await expect(outcome).resolves.toEqual({ status: "paid", requestId: "id", hash: "hash" });
  });

  it("ignores messages from any other site or window", async () => {
    const outcome = openCheckout(checkout);
    await vi.waitFor(() => expect(listeners.size).toBe(1));
    message("https://evil.example", paid);
    message("https://totalis.example", paid, {});
    popup.closed = true;
    await expect(outcome).resolves.toEqual({ status: "closed" });
  });

  it("closes the empty window if the order could not be created", async () => {
    await expect(openCheckout(Promise.reject(new Error("Sold out")))).rejects.toThrow("Sold out");
    expect(popup.closed).toBe(true);
  });
});

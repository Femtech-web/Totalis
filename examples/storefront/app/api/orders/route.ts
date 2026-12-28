import { randomInt } from "node:crypto";
import { findPrint } from "@/lib/catalogue";
import { totalis } from "@/lib/totalis";

/** The price comes from our catalogue, never from the browser. */
export async function POST(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { print?: unknown } | null;
  const print = findPrint(body?.print);
  if (!print) return Response.json({ error: "Unknown print" }, { status: 404 });
  const reference = `HPR-${print.id}-${randomInt(100_000, 999_999)}`;
  const payment = totalis.createPayment({
    amount: print.price,
    title: `${print.title}. ${print.edition}`,
    reference,
    expiresInSeconds: 60 * 60,
  });
  return Response.json({ reference, token: payment.token, url: payment.url });
}

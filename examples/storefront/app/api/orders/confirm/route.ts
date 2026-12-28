import { TotalisError } from "@totalis/checkout";
import { findPrint } from "@/lib/catalogue";
import { totalis } from "@/lib/totalis";

/** Fulfils an order only after Stellar confirms it was paid in full. */
export async function POST(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const { token, reference, hash } = body ?? {};
  if (typeof token !== "string" || typeof reference !== "string") {
    return Response.json({ error: "Missing order" }, { status: 400 });
  }
  const print = findPrint(reference.split("-")[1]);
  if (!print) return Response.json({ error: "Unknown order" }, { status: 404 });
  try {
    const result = await totalis.verifyPayment(token, {
      amount: print.price,
      reference,
      ...(typeof hash === "string" ? { hash } : {}),
    });
    return Response.json(
      result.status === "paid"
        ? { status: "paid", received: result.receipt.received, hash: result.receipt.hash }
        : { status: result.status },
    );
  } catch (error) {
    if (error instanceof TotalisError) {
      return Response.json({ error: error.message }, { status: 422 });
    }
    throw error;
  }
}

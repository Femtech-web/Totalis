import type { Metadata } from "next";
import { assetCode, decodeRequest, formatAmount, parseAmount } from "@totalis/core";
import { Checkout } from "@/components/checkout/checkout";
import { CheckoutHeader, SiteFooter } from "@/components/site/header";
import { ButtonLink } from "@/components/ui/button";
import type { PracticeProfile } from "@/lib/wallet";

interface Props {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function read(token: string) {
  try {
    return decodeRequest(token);
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const request = read((await params).token);
  if (!request) return { title: "Payment link not readable", robots: { index: false } };
  const amount = `${formatAmount(parseAmount(request.amount), 2, 7)} ${assetCode(request.asset)}`;
  return {
    title: `Pay ${amount}${request.merchantName ? ` to ${request.merchantName}` : ""}`,
    description: request.title,
    robots: { index: false },
  };
}

const PROFILES = ["split", "invest", "unclaimed"] as const satisfies readonly PracticeProfile[];

function originOf(value: string | string[] | undefined): string | null {
  if (typeof value !== "string") return null;
  try {
    const { origin, protocol } = new URL(value);
    return protocol === "https:" || protocol === "http:" ? origin : null;
  } catch {
    return null;
  }
}

export default async function PayPage({ params, searchParams }: Props) {
  const { token } = await params;
  const query = await searchParams;
  const request = read(token);
  if (!request) {
    return (
      <>
        <CheckoutHeader />
        <main className="mx-auto max-w-[1160px] px-5 py-16 sm:px-10">
          <h1 className="text-[40px] leading-tight font-medium tracking-[-0.045em]">
            This payment link is damaged
          </h1>
          <p className="mt-4 max-w-[48ch] text-slate">
            Part of it is missing, so we cannot tell who should be paid or how much. Ask the sender
            to share it again.
          </p>
          <ButtonLink href="/" tone="quiet" className="mt-8">
            About Totalis
          </ButtonLink>
        </main>
        <SiteFooter />
      </>
    );
  }
  const practice =
    request.network === "testnet"
      ? (PROFILES.find((profile) => profile === query.practice) ?? null)
      : null;
  return (
    <Checkout request={request} token={token} practice={practice} opener={originOf(query.opener)} />
  );
}

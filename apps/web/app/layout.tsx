import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { NETWORK_KEY, THEME_KEY } from "@/lib/theme";
import "./globals.css";

const neueMontreal = localFont({
  src: [
    { path: "./fonts/PPNeueMontreal-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/PPNeueMontreal-Medium.woff2", weight: "500", style: "normal" },
    { path: "./fonts/PPNeueMontreal-Bold.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-neue-montreal",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: "Totalis: pay with the value you already own", template: "%s · Totalis" },
  description:
    "Universal asset-funded checkout infrastructure for Stellar. Customers pay with eligible assets they already hold, while merchants receive exactly what they request.",
  openGraph: { type: "website", siteName: "Totalis" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#fbfcfd" };

/** Runs before the first paint, so a visitor's theme and network never flash the default first. */
const RESTORE = `try{var d=document.documentElement.dataset,s=localStorage;if(s.getItem("${THEME_KEY}")==="dark")d.theme="dark";if(s.getItem("${NETWORK_KEY}")==="mainnet")d.network="mainnet"}catch{}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={neueMontreal.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: RESTORE }} />
      </head>
      <body className="min-h-dvh font-sans text-[15px] leading-relaxed">{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Halden Print Room",
  description: "Two-colour risograph prints. Pay from any Stellar balance.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-dvh font-sans text-[16px] leading-relaxed antialiased">
        {children}
      </body>
    </html>
  );
}

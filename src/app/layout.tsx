import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://blinkguard-sigma.vercel.app"),
  title: "BlinkGuard — Plain-English Solana Safety Shield, Blinks & Pay-With-Any-Token",
  description:
    "Check any Solana token in plain English before you buy, share live Solana Blinks on X, and accept Solana Pay in any safe long-tail token — powered by CoinGecko API.",
  openGraph: {
    title: "BlinkGuard — Plain-English Solana Safety Shield, Blinks & Pay-With-Any-Token",
    description: "Check any Solana token in plain English before you buy, share live Solana Blinks on X, and accept Solana Pay in any safe long-tail token — powered by CoinGecko API.",
    url: "https://blinkguard-sigma.vercel.app",
    siteName: "BlinkGuard",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "BlinkGuard — Plain-English Solana Safety Shield, Blinks & Pay-With-Any-Token",
    description: "Check any Solana token in plain English before you buy, share live Solana Blinks on X, and accept Solana Pay in any safe long-tail token — powered by CoinGecko API.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full bg-[#f6f8fb] text-[#0f172a] flex flex-col">
        {children}
        <Analytics />
      </body>
    </html>
  );
}

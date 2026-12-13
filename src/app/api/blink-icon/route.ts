import { NextRequest, NextResponse } from "next/server";
import { cleanText, escapeXml } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const verdictRaw = (req.nextUrl.searchParams.get("verdict") || "SAFE").toUpperCase();
  const verdict = verdictRaw === "DANGER" ? "DANGER" : verdictRaw === "CAUTION" ? "CAUTION" : "SAFE";
  const rawSymbol = cleanText(req.nextUrl.searchParams.get("symbol") || "SOL", 14) || "SOL";
  const symbol = escapeXml(rawSymbol);
  const parsedScore = Number(req.nextUrl.searchParams.get("score") ?? 85);
  const scoreNum = Number.isFinite(parsedScore) ? Math.max(0, Math.min(100, Math.round(parsedScore))) : 85;

  const bg = verdict === "SAFE" ? "#059669" : verdict === "CAUTION" ? "#d97706" : "#e11d48";
  const accent = verdict === "SAFE" ? "#a7f3d0" : verdict === "CAUTION" ? "#fde68a" : "#fecdd3";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
  <rect width="600" height="600" rx="48" fill="#0f172a"/>
  <rect x="28" y="28" width="544" height="544" rx="36" fill="${bg}" fill-opacity="0.14" stroke="${bg}" stroke-width="6"/>
  <text x="300" y="128" text-anchor="middle" fill="${accent}" font-family="system-ui, -apple-system, sans-serif" font-size="26" font-weight="700" letter-spacing="4">BLINKGUARD · SOLANA</text>
  <rect x="175" y="165" width="250" height="64" rx="32" fill="${bg}"/>
  <text x="300" y="207" text-anchor="middle" fill="#ffffff" font-family="system-ui, -apple-system, sans-serif" font-size="30" font-weight="800">${verdict}</text>
  <text x="300" y="335" text-anchor="middle" fill="#ffffff" font-family="system-ui, -apple-system, sans-serif" font-size="88" font-weight="900">${symbol}</text>
  <text x="300" y="425" text-anchor="middle" fill="${accent}" font-family="monospace" font-size="52" font-weight="800">${scoreNum} / 100</text>
  <text x="300" y="518" text-anchor="middle" fill="#94a3b8" font-family="monospace" font-size="20">Powered by CoinGecko API + Solana RPC</text>
</svg>`;

  return new NextResponse(svg, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=120",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

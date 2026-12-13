import { NextRequest, NextResponse } from "next/server";
import {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { inspectTokenForConsumer } from "@/lib/guard-engine";
import { checkRateLimit, cleanText, isValidBase58, readSafeJson } from "@/lib/security";

export const dynamic = "force-dynamic";

const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

const ACTIONS_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "X-Action-Version": "2.2.1",
  "X-Blockchain-Ids": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
};

type SolanaBlockhash = Awaited<ReturnType<Connection["getLatestBlockhash"]>>["blockhash"];
let cachedBlockhash: { blockhash: SolanaBlockhash; expiresAt: number } | null = null;

async function getCachedRecentBlockhash(): Promise<SolanaBlockhash> {
  const now = Date.now();
  if (cachedBlockhash && cachedBlockhash.expiresAt > now) {
    return cachedBlockhash.blockhash;
  }
  const rpcUrl = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
  const connection = new Connection(rpcUrl, "confirmed");
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  cachedBlockhash = { blockhash, expiresAt: now + 12_000 };
  return blockhash;
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: ACTIONS_CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  const limited = checkRateLimit(req, "actions-guard-get", 25, 60_000, ACTIONS_CORS_HEADERS);
  if (limited) return limited;

  try {
    const tokenParam = cleanText(req.nextUrl.searchParams.get("token") || "BONK", 64) || "BONK";
    const origin = req.nextUrl.origin;
    const report = await inspectTokenForConsumer(tokenParam);

    const badgeEmoji =
      report.verdict === "SAFE" ? "🟢 SAFE" : report.verdict === "CAUTION" ? "🟡 CAUTION" : "🔴 DANGER";
    const holderText =
      report.token.top10HolderPct !== null
        ? `Top 10 Holders: ${report.token.top10HolderPct}%`
        : "Top Holders: Live";
    const mintText = !report.solanaAudit.verified
      ? "Mint Unverified"
      : report.solanaAudit.mintRevoked
      ? "Mint Locked ✓"
      : "Mint ACTIVE ⚠️";
    const freezeText = !report.solanaAudit.verified
      ? "Freeze Unverified"
      : report.solanaAudit.freezeRevoked
      ? "Freeze Off ✓"
      : "Freeze ACTIVE ⚠️";

    const iconUrl = `${origin}/api/blink-icon?verdict=${encodeURIComponent(
      report.verdict
    )}&symbol=${encodeURIComponent(report.token.symbol)}&score=${report.safetyScore}`;

    const payload = {
      type: "action",
      icon: iconUrl,
      title: `${badgeEmoji} · ${report.token.symbol} (${report.safetyScore}/100) — BlinkGuard`,
      description: `${report.plainSummary} | Liq: $${Math.round(
        report.token.reserveUsd
      ).toLocaleString()} (${report.token.dexName}) • ${holderText} • ${mintText} • ${freezeText} • Powered by CoinGecko API.`,
      label: "Stamp Safety Check On-Chain",
      links: {
        actions: [
          {
            type: "transaction",
            label: `Verify & Stamp ${report.token.symbol} (${report.safetyScore}/100)`,
            href: `${origin}/api/actions/guard?token=${encodeURIComponent(
              report.token.mintAddress || tokenParam
            )}`,
          },
          {
            type: "transaction",
            label: "Check Any Solana Token",
            href: `${origin}/api/actions/guard?token={token}`,
            parameters: [
              {
                name: "token",
                label: "Paste Solana ticker or mint (e.g. JUP, WIF, BONK)",
                required: true,
              },
            ],
          },
        ],
      },
    };

    return NextResponse.json(payload, { headers: ACTIONS_CORS_HEADERS });
  } catch {
    return NextResponse.json(
      { error: "Unable to generate BlinkGuard Solana Action card for that token." },
      { status: 400, headers: ACTIONS_CORS_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, "actions-guard-post", 20, 60_000, ACTIONS_CORS_HEADERS);
  if (limited) return limited;

  try {
    const tokenParam = cleanText(req.nextUrl.searchParams.get("token") || "BONK", 64) || "BONK";
    const body = await readSafeJson<{ account?: unknown }>(req, 8_192);

    if (!body || typeof body.account !== "string" || !isValidBase58(body.account)) {
      return NextResponse.json(
        { error: "Valid Solana payer 'account' public key is required." },
        { status: 400, headers: ACTIONS_CORS_HEADERS }
      );
    }

    const payer = new PublicKey(body.account.trim());
    const [report, blockhash] = await Promise.all([
      inspectTokenForConsumer(tokenParam),
      getCachedRecentBlockhash(),
    ]);

    const safeSymbol = cleanText(report.token.symbol, 14).replace(/[^A-Za-z0-9._-]/g, "") || "TOKEN";
    const memoText = `BlinkGuard:${safeSymbol}:${report.verdict}:${report.safetyScore}/100:Liq$${Math.round(
      report.token.reserveUsd
    )}:CoinGeckoAPI`;

    const tx = new Transaction();
    tx.feePayer = payer;
    tx.recentBlockhash = blockhash;
    tx.add(
      new TransactionInstruction({
        keys: [{ pubkey: payer, isSigner: true, isWritable: true }],
        programId: MEMO_PROGRAM_ID,
        data: Buffer.from(memoText, "utf8"),
      })
    );

    const serializedBytes = await tx.serialize({
      requireAllSignatures: false,
      verifySignatures: false,
    });
    const serialized = Buffer.from(serializedBytes).toString("base64");

    return NextResponse.json(
      {
        type: "transaction",
        transaction: serialized,
        message: `${report.verdict} (${report.safetyScore}/100): ${report.headline} — Powered by CoinGecko API`,
      },
      { headers: ACTIONS_CORS_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to build Solana Blink transaction." },
      { status: 500, headers: ACTIONS_CORS_HEADERS }
    );
  }
}

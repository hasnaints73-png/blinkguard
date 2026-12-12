import { NextRequest, NextResponse } from "next/server";
import { inspectTokenForConsumer } from "@/lib/guard-engine";
import { checkRateLimit, safeErrorResponse, UserError } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, "guard", 25, 60_000);
  if (limited) return limited;

  try {
    const body = (await req.json().catch(() => null)) as { query?: unknown } | null;
    if (!body || typeof body.query !== "string" || !body.query.trim()) {
      throw new UserError("Enter a Solana token name (like BONK, JUP, WIF) or mint address.", 400);
    }
    const query = body.query.trim();
    if (query.length > 80) {
      throw new UserError("Token query must be 80 characters or fewer.", 400);
    }
    const report = await inspectTokenForConsumer(query);
    return NextResponse.json(report);
  } catch (err) {
    return safeErrorResponse(err, "Unable to run safety check right now. Please try again.");
  }
}

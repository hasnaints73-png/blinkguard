import { NextRequest, NextResponse } from "next/server";
import { buildPayWithAnyTokenCheckout } from "@/lib/guard-engine";
import { checkRateLimit, safeErrorResponse, UserError } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, "pay", 25, 60_000);
  if (limited) return limited;

  try {
    const body = (await req.json().catch(() => null)) as {
      recipient?: unknown;
      amountUsd?: unknown;
      tokenQuery?: unknown;
      label?: unknown;
    } | null;

    if (!body || typeof body.recipient !== "string") {
      throw new UserError("Enter a valid Solana receiving wallet address.", 400);
    }

    const amountUsd = Number(body.amountUsd);
    const tokenQuery = typeof body.tokenQuery === "string" ? body.tokenQuery : "SOL";
    const label = typeof body.label === "string" ? body.label : "BlinkGuard Checkout";

    const checkout = await buildPayWithAnyTokenCheckout({
      recipient: body.recipient,
      amountUsd,
      tokenQuery,
      label,
    });
    return NextResponse.json(checkout);
  } catch (err) {
    return safeErrorResponse(err, "Unable to generate Solana Pay checkout right now.");
  }
}

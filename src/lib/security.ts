import { NextRequest, NextResponse } from "next/server";

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
const MAX_KEYS = 2000;

export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim().slice(0, 64);
  return req.headers.get("x-real-ip")?.trim().slice(0, 64) || "anonymous";
}

export function checkRateLimit(
  req: NextRequest,
  scope: string,
  maxReq = 25,
  windowMs = 60_000
): NextResponse | null {
  const now = Date.now();
  const key = `${scope}:${getClientIp(req)}`;
  if (buckets.size > MAX_KEYS) {
    for (const [k, v] of buckets.entries()) {
      if (v.resetAt <= now) buckets.delete(k);
    }
    if (buckets.size > MAX_KEYS) {
      const oldest = buckets.keys().next().value;
      if (oldest) buckets.delete(oldest);
    }
  }
  const hit = buckets.get(key);
  if (!hit || hit.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return null;
  }
  if (hit.count >= maxReq) {
    return NextResponse.json(
      { error: "Too many requests — please wait a few seconds." },
      { status: 429, headers: { "Retry-After": "15" } }
    );
  }
  hit.count += 1;
  return null;
}

export function isValidBase58(val: string | null | undefined): boolean {
  return typeof val === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(val.trim());
}

export function cleanText(val: string | null | undefined, maxLen = 48): string {
  if (!val || typeof val !== "string") return "";
  return val
    .replace(/[\r\n\t\x00-\x1f\x7f]/g, " ")
    .replace(/[`<>{}\[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export class UserError extends Error {
  status: number;
  constructor(msg: string, status = 400) {
    super(msg);
    this.status = status;
  }
}

export function safeErrorResponse(err: unknown, fallback: string): NextResponse {
  if (err instanceof UserError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error("[BlinkGuard Error]", err instanceof Error ? err.message : String(err));
  return NextResponse.json({ error: fallback }, { status: 500 });
}

import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
const MAX_KEYS = 2000;

export function getClientIp(req: NextRequest): string {
  const vercelIp = req.headers.get("x-vercel-forwarded-for");
  if (vercelIp) return vercelIp.split(",")[0].trim().slice(0, 64);
  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim().slice(0, 64);
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim().slice(0, 64);
  return "anonymous";
}

export function checkRateLimit(
  req: NextRequest,
  scope: string,
  maxReq = 25,
  windowMs = 60_000,
  extraHeaders?: Record<string, string>
): NextResponse | null {
  const now = Date.now();
  const key = `${scope}:${getClientIp(req)}`;
  const hit = buckets.get(key);
  if (hit && hit.resetAt > now) {
    if (hit.count >= maxReq) {
      return NextResponse.json(
        { error: "Too many requests — please wait a few seconds." },
        { status: 429, headers: { "Retry-After": "15", ...(extraHeaders || {}) } }
      );
    }
    hit.count += 1;
    return null;
  }

  if (buckets.size >= MAX_KEYS) {
    for (const [k, v] of buckets.entries()) {
      if (v.resetAt <= now) buckets.delete(k);
      if (buckets.size < MAX_KEYS * 0.8) break;
    }
    if (buckets.size >= MAX_KEYS) {
      const oldest = buckets.keys().next().value;
      if (oldest) buckets.delete(oldest);
    }
  }

  buckets.set(key, { count: 1, resetAt: now + windowMs });
  return null;
}

export function isValidBase58(val: string | null | undefined): boolean {
  if (typeof val !== "string") return false;
  const trimmed = val.trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed)) return false;
  try {
    return new PublicKey(trimmed).toBytes().length === 32;
  } catch {
    return false;
  }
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

export function escapeXml(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function readSafeJson<T>(req: NextRequest, maxBytes = 16_384): Promise<T | null> {
  const cl = Number(req.headers.get("content-length") || 0);
  if (Number.isFinite(cl) && cl > maxBytes) {
    throw new UserError("Request payload too large.", 413);
  }
  const raw = await req.text().catch(() => "");
  if (!raw) return null;
  if (raw.length > maxBytes) {
    throw new UserError("Request payload too large.", 413);
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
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

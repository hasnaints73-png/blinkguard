import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, isValidBase58, safeErrorResponse, UserError } from "@/lib/security";

export const dynamic = "force-dynamic";

const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const RENT_PER_EMPTY_ACCOUNT_SOL = 0.00203928;

export interface ConsumerWalletHolding {
  mint: string;
  program: "SPL Token" | "Token-2022";
  symbol: string;
  name: string;
  balanceUi: number;
  valueUsd: number | null;
  reserveUsd: number;
  verdict: "SAFE" | "CAUTION" | "DANGER";
  plainReason: string;
}

export interface ConsumerWalletXray {
  walletAddress: string;
  solBalance: number;
  solPriceUsd: number;
  totalAccounts: number;
  splCount: number;
  token2022Count: number;
  emptyAccounts: number;
  reclaimableSol: number;
  reclaimableUsd: number;
  safeCount: number;
  cautionCount: number;
  dangerCount: number;
  headline: string;
  holdings: ConsumerWalletHolding[];
  checkedAt: string;
  tier: "pro" | "demo";
}

interface CacheEntry {
  data: ConsumerWalletXray;
  fetchedAt: number;
}
const MAX_CACHE = 200;
const TTL_MS = 60_000;
const cache = new Map<string, CacheEntry>();

async function rpcCall<T>(method: string, params: unknown[]): Promise<T | null> {
  const rpcUrl = process.env.SOLANA_RPC_URL?.trim() || "https://api.mainnet-beta.solana.com";
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { result?: T };
    return j.result ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchCg<T>(path: string): Promise<T | null> {
  const key = process.env.COINGECKO_API_KEY?.trim() || "";
  const isPro = (process.env.COINGECKO_API_TIER || "pro").toLowerCase() === "pro" && key.length > 0;
  const base = isPro ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (key) headers[isPro ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = key;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const res = await fetch(`${base}${path}`, { headers, signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface RpcAcc {
  account?: {
    data?: {
      parsed?: {
        info?: {
          mint?: string;
          tokenAmount?: { uiAmount?: number | null; amount?: string };
        };
      };
    };
  };
}

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, "wallet-xray", 20, 60_000);
  if (limited) return limited;

  try {
    const body = (await req.json().catch(() => null)) as { address?: unknown } | null;
    const address = typeof body?.address === "string" ? body.address.trim() : "";
    if (!isValidBase58(address)) {
      throw new UserError("Paste a valid Solana wallet address (32–44 Base58 characters).", 400);
    }

    const hit = cache.get(address);
    if (hit && Date.now() - hit.fetchedAt < TTL_MS) {
      return NextResponse.json(hit.data);
    }

    const [balRes, splRes, t22Res, solPriceRes] = await Promise.all([
      rpcCall<{ value?: number }>("getBalance", [address]),
      rpcCall<{ value?: RpcAcc[] }>("getTokenAccountsByOwner", [
        address,
        { programId: SPL_TOKEN_PROGRAM },
        { encoding: "jsonParsed" },
      ]),
      rpcCall<{ value?: RpcAcc[] }>("getTokenAccountsByOwner", [
        address,
        { programId: TOKEN_2022_PROGRAM },
        { encoding: "jsonParsed" },
      ]),
      fetchCg<{ solana?: { usd?: number } }>("/simple/price?ids=solana&vs_currencies=usd"),
    ]);

    const splList = splRes?.value || [];
    const t22List = t22Res?.value || [];
    const solBalance = Number(((balRes?.value ?? 0) / 1_000_000_000).toFixed(4));
    const solPriceUsd = Number(solPriceRes?.solana?.usd ?? 0);

    let emptyAccounts = 0;
    const activeMap = new Map<
      string,
      { mint: string; program: "SPL Token" | "Token-2022"; balanceUi: number }
    >();

    const ingest = (items: RpcAcc[], program: "SPL Token" | "Token-2022") => {
      for (const item of items) {
        const info = item.account?.data?.parsed?.info;
        const mint = info?.mint;
        if (!mint) continue;
        const raw = info?.tokenAmount?.amount || "0";
        const ui = info?.tokenAmount?.uiAmount ?? 0;
        if (raw === "0" || ui <= 0) {
          emptyAccounts += 1;
          continue;
        }
        const prev = activeMap.get(mint);
        if (prev) prev.balanceUi += ui;
        else activeMap.set(mint, { mint, program, balanceUi: ui });
      }
    };
    ingest(splList, "SPL Token");
    ingest(t22List, "Token-2022");

    const activeSlice = Array.from(activeMap.values()).slice(0, 18);
    const cgMap = new Map<string, { symbol: string; name: string; priceUsd: number; reserveUsd: number }>();

    if (activeSlice.length > 0) {
      const joined = activeSlice.map((a) => a.mint).join(",");
      const multi = await fetchCg<{
        data?: Array<{
          attributes?: {
            address?: string;
            symbol?: string;
            name?: string;
            price_usd?: string | null;
            total_reserve_in_usd?: string | null;
          };
        }>;
      }>(`/onchain/networks/solana/tokens/multi/${encodeURIComponent(joined)}`);

      for (const row of multi?.data || []) {
        const addr = row.attributes?.address;
        if (!addr) continue;
        cgMap.set(addr, {
          symbol: row.attributes?.symbol || "TOKEN",
          name: row.attributes?.name || "Unknown Token",
          priceUsd: Number.parseFloat(row.attributes?.price_usd || "0") || 0,
          reserveUsd: Number.parseFloat(row.attributes?.total_reserve_in_usd || "0") || 0,
        });
      }
    }

    const holdings: ConsumerWalletHolding[] = activeSlice
      .map((item): ConsumerWalletHolding => {
        const cg = cgMap.get(item.mint);
        if (!cg || cg.priceUsd <= 0 || cg.reserveUsd < 1000) {
          return {
            mint: item.mint,
            program: item.program,
            symbol: cg?.symbol || `${item.mint.slice(0, 4)}…`,
            name: cg?.name || (item.program === "Token-2022" ? "Token-2022 Asset" : "Unlisted Spam / Dust"),
            balanceUi: Number(item.balanceUi.toPrecision(6)),
            valueUsd: null,
            reserveUsd: cg?.reserveUsd ?? 0,
            verdict: "DANGER",
            plainReason:
              item.program === "Token-2022"
                ? "Unindexed Token-2022 mint — ignore unknown links or unsolicited airdrop prompts."
                : "Zero real DEX liquidity (<$1K) — likely an unsolicited scam airdrop or dead token.",
          };
        }

        const valueUsd = Number((item.balanceUi * cg.priceUsd).toFixed(2));
        if (cg.reserveUsd < 50_000) {
          return {
            mint: item.mint,
            program: item.program,
            symbol: cg.symbol,
            name: cg.name,
            balanceUi: Number(item.balanceUi.toPrecision(6)),
            valueUsd,
            reserveUsd: cg.reserveUsd,
            verdict: "CAUTION",
            plainReason: `Thin liquidity ($${Math.round(cg.reserveUsd).toLocaleString("en-US")}) — expect high slippage if you sell.`,
          };
        }

        return {
          mint: item.mint,
          program: item.program,
          symbol: cg.symbol,
          name: cg.name,
          balanceUi: Number(item.balanceUi.toPrecision(6)),
          valueUsd,
          reserveUsd: cg.reserveUsd,
          verdict: "SAFE",
          plainReason: `Healthy liquid Solana market ($${Math.round(cg.reserveUsd).toLocaleString("en-US")} DEX reserve).`,
        };
      })
      .sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));

    const safeCount = holdings.filter((h) => h.verdict === "SAFE").length;
    const cautionCount = holdings.filter((h) => h.verdict === "CAUTION").length;
    const dangerCount = holdings.filter((h) => h.verdict === "DANGER").length;
    const reclaimableSol = Number((emptyAccounts * RENT_PER_EMPTY_ACCOUNT_SOL).toFixed(5));
    const reclaimableUsd = Number((reclaimableSol * solPriceUsd).toFixed(2));

    const headline =
      dangerCount > 0
        ? `Found ${dangerCount} suspicious dust/unlisted token${dangerCount > 1 ? "s" : ""} & ${emptyAccounts} empty rent-locking accounts`
        : `Clean wallet — ${safeCount} verified liquid holdings & ${emptyAccounts} empty accounts`;

    const tier: "pro" | "demo" =
      (process.env.COINGECKO_API_TIER || "pro").toLowerCase() === "pro" &&
      Boolean(process.env.COINGECKO_API_KEY?.trim())
        ? "pro"
        : "demo";

    const payload: ConsumerWalletXray = {
      walletAddress: address,
      solBalance,
      solPriceUsd,
      totalAccounts: splList.length + t22List.length,
      splCount: splList.length,
      token2022Count: t22List.length,
      emptyAccounts,
      reclaimableSol,
      reclaimableUsd,
      safeCount,
      cautionCount,
      dangerCount,
      headline,
      holdings,
      checkedAt: new Date().toISOString(),
      tier,
    };

    if (cache.size >= MAX_CACHE) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    cache.set(address, { data: payload, fetchedAt: Date.now() });

    return NextResponse.json(payload);
  } catch (err) {
    return safeErrorResponse(err, "Unable to scan Solana wallet right now.");
  }
}

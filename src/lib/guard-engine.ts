import QRCode from "qrcode";
import { cleanText, isValidBase58, UserError } from "./security";

export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export interface PlainCheckItem {
  id: string;
  question: string;
  answer: string;
  detail: string;
  status: "safe" | "caution" | "danger";
  source: "Solana Mainnet RPC" | "CoinGecko Analyst Pro" | "CoinGecko On-Chain API";
}

export interface ConsumerGuardReport {
  checkedAt: string;
  tier: "pro" | "demo";
  verdict: "SAFE" | "CAUTION" | "DANGER";
  headline: string;
  plainSummary: string;
  safetyScore: number; // 0-100
  token: {
    symbol: string;
    name: string;
    mintAddress: string;
    poolAddress: string;
    poolName: string;
    dexName: string;
    imageUrl: string | null;
    priceUsd: number;
    priceChange24h: number;
    reserveUsd: number;
    volume24hUsd: number;
    fdvUsd: number | null;
    ageHours: number | null;
    uniqueTraders24h: number;
    buyPressurePct: number;
    top10HolderPct: number | null;
    decimals: number;
  };
  solanaAudit: {
    verified: boolean;
    mintRevoked: boolean;
    freezeRevoked: boolean;
    isToken2022: boolean;
  };
  checks: PlainCheckItem[];
  sampleSwapQuote: {
    inputSol: number;
    estimatedOutUi: number;
    priceImpactPct: number;
    routeLabels: string[];
    jupiterUrl: string;
  } | null;
}

export interface TrendingVibeCard {
  poolAddress: string;
  mintAddress: string;
  symbol: string;
  name: string;
  poolName: string;
  dexName: string;
  imageUrl: string | null;
  priceUsd: number;
  change24h: number;
  reserveUsd: number;
  volume24hUsd: number;
  ageHours: number | null;
  buyPressurePct: number;
  quickBadge: "Healthy Depth" | "Trending Fast" | "Thin Liquidity";
}

export interface PayCheckoutResult {
  generatedAt: string;
  recipient: string;
  amountUsd: number;
  label: string;
  token: {
    symbol: string;
    name: string;
    mintAddress: string;
    isNativeSol: boolean;
    priceUsd: number;
    tokenAmountUi: number;
    reserveUsd: number | null;
  };
  merchantSafety: {
    allowed: boolean;
    verdict: "SAFE" | "CAUTION" | "BLOCKED";
    reason: string;
    mintRevoked: boolean;
    freezeRevoked: boolean;
  };
  solanaPayUri: string;
  qrDataUrl: string;
}

interface CacheEntry<T> {
  value: T;
  fetchedAt: number;
  expiresAt: number;
}

const MAX_CACHE = 200;
const MAX_STALE_MS = 300_000;
const cgCache = new Map<string, CacheEntry<unknown>>();

function getCgConfig() {
  const tier = process.env.COINGECKO_API_TIER === "pro" ? "pro" : "demo";
  const key = process.env.COINGECKO_API_KEY?.trim() || "";
  const baseUrl =
    tier === "pro" ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (key) {
    headers[tier === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = key;
  }
  return { tier: tier as "pro" | "demo", baseUrl, headers };
}

async function cgFetch<T>(path: string, ttlMs = 60_000, skipEmpty = false): Promise<T> {
  const { tier, baseUrl, headers } = getCgConfig();
  const key = `${tier}:${path}`;
  const now = Date.now();
  const hit = cgCache.get(key);
  if (hit && hit.expiresAt > now) {
    cgCache.delete(key);
    cgCache.set(key, hit);
    return hit.value as T;
  }

  const usableStale = hit && now - hit.fetchedAt <= MAX_STALE_MS ? hit : null;
  if (hit && !usableStale) cgCache.delete(key);

  const res = await fetch(`${baseUrl}${path}`, {
    headers,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    if (usableStale) return usableStale.value as T;
    throw new Error(`CoinGecko HTTP ${res.status}`);
  }

  const data = (await res.json()) as T;
  const rawArr =
    typeof data === "object" && data !== null && "data" in data
      ? (data as Record<string, unknown>).data
      : undefined;
  const isEmpty = skipEmpty && Array.isArray(rawArr) && rawArr.length === 0;

  if (!isEmpty && key.length <= 256) {
    if (cgCache.size >= MAX_CACHE) {
      const oldest = cgCache.keys().next().value;
      if (oldest) cgCache.delete(oldest);
    }
    cgCache.set(key, { value: data, fetchedAt: now, expiresAt: now + ttlMs });
  }
  return data;
}

interface RawIncluded {
  id: string;
  type: string;
  attributes?: {
    address?: string;
    name?: string;
    symbol?: string;
    image_url?: string | null;
    decimals?: number;
  };
}

interface RawPool {
  id: string;
  attributes: {
    address?: string;
    name?: string;
    base_token_price_usd?: string;
    reserve_in_usd?: string;
    fdv_usd?: string | null;
    pool_created_at?: string | null;
    volume_usd?: { h24?: string };
    price_change_percentage?: { h24?: string };
    transactions?: {
      h24?: { buys?: number; sells?: number; unique_traders?: number; buyers?: number; sellers?: number };
    };
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

function n(v: unknown, fb = 0): number {
  const x = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(x) ? x : fb;
}

function parsePool(raw: RawPool, included: RawIncluded[] = []) {
  const incMap = new Map<string, RawIncluded>();
  for (const i of included) incMap.set(i.id, i);
  const a = raw.attributes || {};
  const baseId = raw.relationships?.base_token?.data?.id || "";
  const dexId = raw.relationships?.dex?.data?.id || "solana-dex";
  const baseInc = incMap.get(baseId)?.attributes;
  const dexInc = incMap.get(dexId)?.attributes;

  const symbol = cleanText(baseInc?.symbol || (a.name || "TOKEN").split("/")[0], 16) || "TOKEN";
  const name = cleanText(baseInc?.name || symbol, 36) || symbol;
  const rawMint = (baseInc?.address || baseId.replace(/^solana_/, "")).trim();
  const mintAddress = isValidBase58(rawMint) ? rawMint : "";
  const rawPool = (a.address || raw.id.replace(/^solana_/, "")).trim();
  const poolAddress = isValidBase58(rawPool) ? rawPool : "";
  const dexName =
    cleanText(
      dexInc?.name || dexId.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      28
    ) || "Solana DEX";
  const poolName = cleanText(a.name || `${symbol} / SOL`, 38) || `${symbol} / SOL`;
  const imageUrl =
    baseInc?.image_url && baseInc.image_url !== "missing.png" ? baseInc.image_url : null;

  const ageHours = a.pool_created_at
    ? Math.max(0, Math.round(((Date.now() - new Date(a.pool_created_at).getTime()) / 3_600_000) * 10) / 10)
    : null;
  const buys24h = n(a.transactions?.h24?.buys, 0);
  const sells24h = n(a.transactions?.h24?.sells, 0);
  const totalTx = buys24h + sells24h;

  return {
    symbol,
    name,
    mintAddress,
    poolAddress,
    poolName,
    dexName,
    imageUrl,
    priceUsd: n(a.base_token_price_usd, 0),
    priceChange24h: n(a.price_change_percentage?.h24, 0),
    reserveUsd: n(a.reserve_in_usd, 0),
    volume24hUsd: n(a.volume_usd?.h24, 0),
    fdvUsd: a.fdv_usd ? n(a.fdv_usd, 0) : null,
    ageHours,
    uniqueTraders24h: n(
      a.transactions?.h24?.unique_traders,
      Math.max(n(a.transactions?.h24?.buyers, 0), n(a.transactions?.h24?.sellers, 0))
    ),
    buyPressurePct: totalTx > 0 ? Math.round((buys24h / totalTx) * 1000) / 10 : 50,
    decimals: typeof baseInc?.decimals === "number" ? baseInc.decimals : 6,
  };
}

const CANONICAL_TICKER_MINTS: Record<string, string> = {
  BONK: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  JUP: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  WIF: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  TRUMP: "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN",
  RAY: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R",
  PYTH: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3",
};

async function resolveConsumerPool(query: string) {
  const rawCleaned = cleanText(query.replace(/^solana_/, ""), 80);
  if (!rawCleaned) throw new UserError("Enter a token name (like BONK, JUP, WIF) or Solana address.", 400);
  const cleaned = CANONICAL_TICKER_MINTS[rawCleaned.toUpperCase()] || rawCleaned;

  if (isValidBase58(cleaned)) {
    try {
      const tp = await cgFetch<{ data: RawPool[]; included?: RawIncluded[] }>(
        `/onchain/networks/solana/tokens/${cleaned}/pools?include=base_token,dex&page=1`,
        60_000,
        true
      );
      if (tp.data?.length) return parsePool(tp.data[0], tp.included);
    } catch {
      // try direct pool address next
    }
    try {
      const dp = await cgFetch<{ data: RawPool; included?: RawIncluded[] }>(
        `/onchain/networks/solana/pools/${cleaned}?include=base_token,dex`,
        60_000
      );
      if (dp.data) return parsePool(dp.data, dp.included);
    } catch {
      // fall through to search
    }
  }

  const search = await cgFetch<{ data: RawPool[]; included?: RawIncluded[] }>(
    `/onchain/search/pools?query=${encodeURIComponent(cleaned)}&network=solana&include=base_token,dex&page=1`,
    60_000,
    true
  );
  if (!search.data?.length) {
    throw new UserError(`Couldn't find "${cleaned}" on Solana. Try BONK, JUP, WIF, or paste a mint address.`, 404);
  }
  return parsePool(search.data[0], search.included);
}

async function inspectSolanaMint(mint: string) {
  if (!isValidBase58(mint)) {
    return { verified: false, mintRevoked: false, freezeRevoked: false, isToken2022: false, decimals: null as number | null };
  }
  if (mint === SOL_MINT) {
    return { verified: true, mintRevoked: true, freezeRevoked: true, isToken2022: false, decimals: 9 };
  }
  const rpcUrl = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getAccountInfo",
        params: [mint, { encoding: "jsonParsed" }],
      }),
      signal: AbortSignal.timeout(6500),
    });
    const json = (await res.json()) as {
      result?: {
        value?: {
          owner?: string;
          data?: {
            parsed?: {
              info?: {
                decimals?: number;
                mintAuthority?: string | null;
                freezeAuthority?: string | null;
              };
            };
          };
        };
      };
    };
    const val = json?.result?.value;
    const info = val?.data?.parsed?.info;
    if (!val || !info) {
      return { verified: false, mintRevoked: false, freezeRevoked: false, isToken2022: false, decimals: null as number | null };
    }
    return {
      verified: true,
      mintRevoked: (info.mintAuthority ?? null) === null,
      freezeRevoked: (info.freezeAuthority ?? null) === null,
      isToken2022: val.owner === TOKEN_2022_PROGRAM,
      decimals: typeof info.decimals === "number" ? info.decimals : null,
    };
  } catch {
    return { verified: false, mintRevoked: false, freezeRevoked: false, isToken2022: false, decimals: null as number | null };
  }
}

async function fetchSampleJupiterSwap(outputMint: string, outDecimals: number) {
  if (!isValidBase58(outputMint) || outputMint === SOL_MINT) return null;
  const inputLamports = "100000000"; // 0.1 SOL exact atomic amount
  const urls = [
    `https://lite-api.jup.ag/swap/v1/quote?inputMint=${SOL_MINT}&outputMint=${outputMint}&amount=${inputLamports}&slippageBps=50`,
    `https://api.jup.ag/swap/v1/quote?inputMint=${SOL_MINT}&outputMint=${outputMint}&amount=${inputLamports}&slippageBps=50`,
  ];
  for (const url of urls) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (!r.ok) continue;
      const q = (await r.json()) as {
        outAmount?: string;
        priceImpactPct?: string;
        routePlan?: { swapInfo?: { label?: string } }[];
      };
      if (!q.outAmount) continue;
      const estimatedOutUi = Number(q.outAmount) / Math.pow(10, outDecimals);
      const priceImpactPct = Math.round(Math.abs(Number(q.priceImpactPct || 0)) * 10000) / 100;
      const routeLabels = Array.from(
        new Set((q.routePlan || []).map((x) => cleanText(x.swapInfo?.label, 24)).filter(Boolean))
      );
      return {
        inputSol: 0.1,
        estimatedOutUi,
        priceImpactPct,
        routeLabels,
        jupiterUrl: `https://jup.ag/swap/SOL-${outputMint}`,
      };
    } catch {
      continue;
    }
  }
  return null;
}

export async function inspectTokenForConsumer(query: string): Promise<ConsumerGuardReport> {
  const { tier } = getCgConfig();
  const pool = await resolveConsumerPool(query);

  const [rpcAudit, holdersResp] = await Promise.all([
    inspectSolanaMint(pool.mintAddress),
    tier === "pro" && pool.mintAddress
      ? cgFetch<{
          data?: { attributes?: { holders?: { percentage?: string }[] } };
        }>(`/onchain/networks/solana/tokens/${pool.mintAddress}/top_holders?holders=10`, 120_000).catch(
          () => null
        )
      : Promise.resolve(null),
  ]);

  const decimals = rpcAudit.decimals ?? pool.decimals ?? 6;
  const sampleSwapQuote = await fetchSampleJupiterSwap(pool.mintAddress, decimals);

  const holdersArr = holdersResp?.data?.attributes?.holders || [];
  const top10HolderPct =
    holdersArr.length > 0
      ? Math.round(holdersArr.reduce((s, h) => s + Number(h.percentage || 0), 0) * 10) / 10
      : null;

  // Compute transparent consumer Safety Score (0-100)
  let score = 0;
  // 1. Mint & Freeze authority (40 pts)
  if (rpcAudit.verified) {
    if (rpcAudit.mintRevoked) score += 20;
    if (rpcAudit.freezeRevoked) score += 20;
  } else {
    score += 18;
  }
  // 2. Liquidity depth (25 pts)
  score +=
    pool.reserveUsd >= 250_000
      ? 25
      : pool.reserveUsd >= 75_000
      ? 20
      : pool.reserveUsd >= 25_000
      ? 14
      : pool.reserveUsd >= 10_000
      ? 7
      : 2;
  // 3. Top-10 holder spread (20 pts)
  if (top10HolderPct !== null) {
    score += top10HolderPct <= 30 ? 20 : top10HolderPct <= 50 ? 14 : top10HolderPct <= 70 ? 7 : 2;
  } else {
    score += 12;
  }
  // 4. Pool age & trader breadth (15 pts)
  const age = pool.ageHours ?? 0;
  score += age >= 168 ? 10 : age >= 24 ? 6 : 2;
  score += pool.uniqueTraders24h >= 150 ? 5 : pool.uniqueTraders24h >= 30 ? 3 : 1;

  const safetyScore = Math.max(5, Math.min(100, Math.round(score)));
  const verdict: ConsumerGuardReport["verdict"] =
    safetyScore >= 72 && rpcAudit.verified && rpcAudit.mintRevoked && rpcAudit.freezeRevoked
      ? "SAFE"
      : safetyScore >= 45
      ? "CAUTION"
      : "DANGER";

  const checks: PlainCheckItem[] = [
    {
      id: "mint",
      question: "Can the creator print infinite new tokens?",
      answer: !rpcAudit.verified
        ? "Could not confirm"
        : rpcAudit.mintRevoked
        ? "No — Minting is permanently locked"
        : "Yes — Mint Authority is still ACTIVE",
      detail: !rpcAudit.verified
        ? "Solana RPC check temporarily unavailable — treat minting authority as unverified until confirmed."
        : rpcAudit.mintRevoked
        ? "Verified directly on Solana Mainnet RPC: nobody can dilute supply."
        : "Warning: the token deployer still holds permission to mint unlimited supply.",
      status: !rpcAudit.verified ? "caution" : rpcAudit.mintRevoked ? "safe" : "danger",
      source: "Solana Mainnet RPC",
    },
    {
      id: "freeze",
      question: "Can anyone freeze your wallet from selling?",
      answer: !rpcAudit.verified
        ? "Could not confirm"
        : rpcAudit.freezeRevoked
        ? "No — Freeze Authority is revoked"
        : "Yes — Freeze Authority is ACTIVE",
      detail: !rpcAudit.verified
        ? "Solana RPC check temporarily unavailable — treat freeze authority as unverified until confirmed."
        : rpcAudit.freezeRevoked
        ? "Verified on-chain: your tokens cannot be frozen in your wallet."
        : "High risk: the authority wallet could block you from transferring or selling.",
      status: !rpcAudit.verified ? "caution" : rpcAudit.freezeRevoked ? "safe" : "danger",
      source: "Solana Mainnet RPC",
    },
    {
      id: "holders",
      question: "Do the top 10 wallets own too much?",
      answer:
        top10HolderPct !== null
          ? `Top 10 wallets hold ${top10HolderPct}% of supply`
          : "Holder breakdown available on Analyst Pro",
      detail:
        top10HolderPct === null
          ? "Connect CoinGecko Analyst Pro to inspect exact whale concentration."
          : top10HolderPct <= 35
          ? "Healthy ownership spread across the community."
          : top10HolderPct <= 60
          ? "Moderate whale concentration — watch for large exits."
          : "Heavy concentration — a few wallets could crash the price.",
      status:
        top10HolderPct === null
          ? "caution"
          : top10HolderPct <= 35
          ? "safe"
          : top10HolderPct <= 60
          ? "caution"
          : "danger",
      source: "CoinGecko Analyst Pro",
    },
    {
      id: "liquidity",
      question: "Is there enough cash in the pool to sell easily?",
      answer: `$${Math.round(pool.reserveUsd).toLocaleString()} live liquidity on ${pool.dexName}`,
      detail:
        pool.reserveUsd >= 100_000
          ? "Deep pool — everyday trades execute with minimal slippage."
          : pool.reserveUsd >= 25_000
          ? "Moderate pool — stick to smaller trade sizes."
          : "Very thin pool — even a small sell could lose 10%+ to slippage.",
      status: pool.reserveUsd >= 100_000 ? "safe" : pool.reserveUsd >= 25_000 ? "caution" : "danger",
      source: "CoinGecko On-Chain API",
    },
    {
      id: "age",
      question: "How battle-tested is this pool?",
      answer:
        pool.ageHours === null
          ? `${pool.uniqueTraders24h.toLocaleString()} active traders (24h)`
          : pool.ageHours >= 48
          ? `${Math.round(pool.ageHours / 24)} days old • ${pool.uniqueTraders24h.toLocaleString()} traders (24h)`
          : `${pool.ageHours.toFixed(1)} hours old (Brand New!)`,
      detail:
        (pool.ageHours ?? 0) >= 168
          ? "Survived past the critical first-week launch window."
          : "Young pool — newly launched Solana tokens carry higher volatility.",
      status: (pool.ageHours ?? 0) >= 168 ? "safe" : (pool.ageHours ?? 0) >= 24 ? "caution" : "danger",
      source: "CoinGecko On-Chain API",
    },
  ];

  const headline =
    verdict === "SAFE"
      ? `${pool.symbol} looks healthy to swap`
      : verdict === "CAUTION"
      ? `Double-check ${pool.symbol} before buying`
      : `High risk detected on ${pool.symbol}`;

  const plainSummary =
    verdict === "SAFE"
      ? `Mint and freeze authorities are revoked on Solana, ${pool.dexName} holds $${Math.round(pool.reserveUsd).toLocaleString()} in live liquidity, and ${pool.uniqueTraders24h.toLocaleString()} people traded it in the last 24 hours.`
      : verdict === "CAUTION"
      ? `${pool.symbol} has active trading on ${pool.dexName}, but check the yellow flags below (liquidity depth, whale share, or young pool age) before risking large amounts.`
      : `Be very careful with ${pool.symbol}. Active contract authorities, thin liquidity, or extreme whale concentration make it easy to lose funds here.`;

  return {
    checkedAt: new Date().toISOString(),
    tier,
    verdict,
    headline,
    plainSummary,
    safetyScore,
    token: {
      ...pool,
      decimals,
      top10HolderPct,
    },
    solanaAudit: {
      verified: rpcAudit.verified,
      mintRevoked: rpcAudit.mintRevoked,
      freezeRevoked: rpcAudit.freezeRevoked,
      isToken2022: rpcAudit.isToken2022,
    },
    checks,
    sampleSwapQuote,
  };
}

export async function getConsumerTrendingFeed(): Promise<TrendingVibeCard[]> {
  try {
    const res = await cgFetch<{ data?: RawPool[]; included?: RawIncluded[] }>(
      "/onchain/networks/solana/trending_pools?page=1&include=base_token,dex",
      90_000
    );
    return (res.data || []).slice(0, 8).map((raw) => {
      const p = parsePool(raw, res.included);
      const quickBadge: TrendingVibeCard["quickBadge"] =
        p.reserveUsd >= 100_000
          ? "Healthy Depth"
          : p.reserveUsd < 25_000
          ? "Thin Liquidity"
          : "Trending Fast";
      return {
        poolAddress: p.poolAddress,
        mintAddress: p.mintAddress,
        symbol: p.symbol,
        name: p.name,
        poolName: p.poolName,
        dexName: p.dexName,
        imageUrl: p.imageUrl,
        priceUsd: p.priceUsd,
        change24h: p.priceChange24h,
        reserveUsd: p.reserveUsd,
        volume24hUsd: p.volume24hUsd,
        ageHours: p.ageHours,
        buyPressurePct: p.buyPressurePct,
        quickBadge,
      };
    });
  } catch {
    return [];
  }
}

export async function buildPayWithAnyTokenCheckout(input: {
  recipient: string;
  amountUsd: number;
  tokenQuery: string;
  label: string;
}): Promise<PayCheckoutResult> {
  const recipient = input.recipient.trim();
  if (!isValidBase58(recipient)) {
    throw new UserError("Enter a valid Solana recipient wallet address.", 400);
  }
  if (!Number.isFinite(input.amountUsd) || input.amountUsd < 0.1 || input.amountUsd > 100_000) {
    throw new UserError("Amount must be between $0.10 and $100,000 USD.", 400);
  }
  const label = cleanText(input.label || "BlinkGuard Merchant", 40) || "BlinkGuard Merchant";
  const tokenQuery = cleanText(input.tokenQuery || "SOL", 64);
  const upper = tokenQuery.toUpperCase();

  let symbol = "SOL";
  let name = "Solana";
  let mintAddress = SOL_MINT;
  let isNativeSol = false;
  let priceUsd = 0;
  let reserveUsd: number | null = null;
  let mintRevoked = true;
  let freezeRevoked = true;
  let tokenDecimals = 9;
  let allowed = true;
  let verdict: "SAFE" | "CAUTION" | "BLOCKED" = "SAFE";
  let reason = "Verified liquid Solana asset priced live via CoinGecko.";

  if (upper === "SOL" || tokenQuery === SOL_MINT) {
    const sp = await cgFetch<{ solana?: { usd?: number } }>(
      "/simple/price?ids=solana&vs_currencies=usd",
      45_000
    );
    priceUsd = Number(sp.solana?.usd || 0);
    if (priceUsd <= 0) throw new UserError("Live SOL price unavailable right now.", 503);
    isNativeSol = true;
    symbol = "SOL";
    name = "Solana (Native)";
    mintAddress = SOL_MINT;
    reason = "Native SOL verified live via CoinGecko FX oracle.";
  } else if (upper === "USDC" || tokenQuery === USDC_MINT) {
    priceUsd = 1.0;
    symbol = "USDC";
    name = "USD Coin";
    mintAddress = USDC_MINT;
    tokenDecimals = 6;
    reason = "USDC stablecoin — 1:1 USD settlement.";
  } else {
    const report = await inspectTokenForConsumer(tokenQuery);
    symbol = report.token.symbol;
    name = report.token.name;
    mintAddress = report.token.mintAddress;
    tokenDecimals = Math.max(0, Math.min(9, Math.trunc(report.token.decimals ?? 6)));
    priceUsd = report.token.priceUsd;
    reserveUsd = report.token.reserveUsd;
    mintRevoked = report.solanaAudit.mintRevoked;
    freezeRevoked = report.solanaAudit.freezeRevoked;

    if (priceUsd <= 0 || !mintAddress) {
      throw new UserError(`Cannot price "${tokenQuery}" for checkout.`, 400);
    }

    // Merchant Safety Gate (fail-closed): block illiquid, frozen, or unverified-authority SPL tokens
    if (report.token.reserveUsd < 25_000 || !report.solanaAudit.verified || !freezeRevoked) {
      allowed = false;
      verdict = "BLOCKED";
      reason =
        report.token.reserveUsd < 25_000
          ? `Blocked for merchant safety: pool liquidity ($${Math.round(report.token.reserveUsd).toLocaleString()}) is below the $25,000 safe-settlement floor.`
          : !report.solanaAudit.verified
          ? "Blocked for merchant safety: could not verify Freeze Authority revocation on Solana RPC."
          : "Blocked for merchant safety: Freeze Authority is ACTIVE on this token.";
    } else if (report.verdict === "CAUTION") {
      verdict = "CAUTION";
      reason = `Accepted with caution: $${Math.round(report.token.reserveUsd).toLocaleString()} pool liquidity verified via CoinGecko.`;
    } else {
      verdict = "SAFE";
      reason = `Safe for instant checkout: $${Math.round(report.token.reserveUsd).toLocaleString()} liquidity & revoked authorities verified.`;
    }
  }

  const rawAmount = input.amountUsd / priceUsd;
  if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 1e15) {
    throw new UserError("Computed token payment quantity is out of safe Solana Pay range.", 400);
  }
  const displayPrecision =
    tokenDecimals === 0
      ? 0
      : rawAmount >= 100
      ? Math.min(2, tokenDecimals)
      : rawAmount >= 1
      ? Math.min(4, tokenDecimals)
      : tokenDecimals;
  const amountStr = rawAmount.toFixed(displayPrecision).replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
  const tokenAmountUi = Number(amountStr);
  if (!Number.isFinite(tokenAmountUi) || tokenAmountUi <= 0) {
    throw new UserError("USD amount is too small for this token's decimal precision.", 400);
  }

  let solanaPayUri = "";
  let qrDataUrl = "";

  if (allowed) {
    const params = new URLSearchParams();
    params.set("amount", amountStr);
    if (!isNativeSol) {
      params.set("spl-token", mintAddress);
    }
    params.set("label", label);
    params.set("message", `Pay $${input.amountUsd.toFixed(2)} USD in ${symbol} via BlinkGuard`);
    params.set("memo", `BlinkGuard:${symbol}:${input.amountUsd.toFixed(2)}USD`);

    solanaPayUri = `solana:${recipient}?${params.toString()}`;
    qrDataUrl = await QRCode.toDataURL(solanaPayUri, {
      width: 300,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    recipient,
    amountUsd: input.amountUsd,
    label,
    token: {
      symbol,
      name,
      mintAddress,
      isNativeSol,
      priceUsd,
      tokenAmountUi,
      reserveUsd,
    },
    merchantSafety: {
      allowed,
      verdict,
      reason,
      mintRevoked,
      freezeRevoked,
    },
    solanaPayUri,
    qrDataUrl,
  };
}

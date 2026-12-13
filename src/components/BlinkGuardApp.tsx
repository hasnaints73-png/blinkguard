"use client";

import { useState, useEffect } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Search,
  Zap,
  QrCode,
  ExternalLink,
  Copy,
  Check,
  Loader2,
  Wallet,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import {
  ConsumerGuardReport,
  PayCheckoutResult,
  TrendingVibeCard,
} from "@/lib/guard-engine";

import type { ConsumerWalletXray } from "@/app/api/wallet-xray/route";

type TabId = "shield" | "blink" | "pay" | "wallet";

const DEFAULT_MERCHANT_WALLET = "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg";

interface WalletProvider {
  connect: () => Promise<{ publicKey: { toString(): string } }>;
}

declare global {
  interface Window {
    solana?: WalletProvider;
    solflare?: WalletProvider;
  }
}

function fmtUsd(v: number | null | undefined, compact = true): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (compact) {
    if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
    if (a >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
    if (a >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  }
  if (a >= 1) return `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (a >= 0.001) return `$${v.toFixed(5)}`;
  if (a === 0) return "$0.00";
  return `$${v.toExponential(2)}`;
}

export function BlinkGuardApp({
  initialReport,
  initialTrending,
  initialCheckout,
}: {
  initialReport: ConsumerGuardReport | null;
  initialTrending: TrendingVibeCard[];
  initialCheckout: PayCheckoutResult | null;
}) {
  const [tab, setTab] = useState<TabId>("shield");
  const [origin, setOrigin] = useState("https://blinkguard.vercel.app");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Shield state
  const [query, setQuery] = useState(initialReport?.token.symbol || "BONK");
  const [report, setReport] = useState<ConsumerGuardReport | null>(initialReport);
  const [loadingGuard, setLoadingGuard] = useState(false);
  const [guardError, setGuardError] = useState<string | null>(null);

  // Pay-with-any-token state
  const [recipient, setRecipient] = useState(DEFAULT_MERCHANT_WALLET);
  const [amountUsd, setAmountUsd] = useState("15");
  const [payToken, setPayToken] = useState("SOL");
  const [merchantLabel, setMerchantLabel] = useState("Solana Coffee Co.");
  const [checkout, setCheckout] = useState<PayCheckoutResult | null>(initialCheckout);
  const [loadingPay, setLoadingPay] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  // Consumer Wallet Rug X-Ray state
  const [walletQuery, setWalletQuery] = useState("86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY");
  const [walletXray, setWalletXray] = useState<ConsumerWalletXray | null>(null);
  const [loadingWallet, setLoadingWallet] = useState(false);
  const [walletErr, setWalletErr] = useState<string | null>(null);

  async function runWalletXray(overrideAddr?: string) {
    const addr = (overrideAddr ?? walletQuery).trim();
    if (!addr) return;
    if (overrideAddr) setWalletQuery(overrideAddr);
    setLoadingWallet(true);
    setWalletErr(null);
    try {
      const res = await fetch("/api/wallet-xray", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: addr }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Wallet scan failed");
      setWalletXray(json as ConsumerWalletXray);
    } catch (e) {
      setWalletErr(e instanceof Error ? e.message : "Could not scan wallet");
    } finally {
      setLoadingWallet(false);
    }
  }

  async function scanMyPhantomWallet() {
    const provider = window.solana || window.solflare;
    if (!provider) {
      setWalletErr("Install Phantom or Solflare to auto-fill, or paste any Solana wallet address.");
      return;
    }
    try {
      const res = await provider.connect();
      const addr = res.publicKey.toString();
      setWalletQuery(addr);
      await runWalletXray(addr);
    } catch {
      setWalletErr("Wallet connection cancelled.");
    }
  }

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  function copy(key: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  async function runCheck(overrideQuery?: string) {
    const q = (overrideQuery ?? query).trim();
    if (!q) return;
    if (overrideQuery) setQuery(overrideQuery);
    setLoadingGuard(true);
    setGuardError(null);
    try {
      const res = await fetch("/api/guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Check failed");
      setReport(json as ConsumerGuardReport);
    } catch (e) {
      setGuardError(e instanceof Error ? e.message : "Could not check token");
    } finally {
      setLoadingGuard(false);
    }
  }

  async function generateCheckout(overrideToken?: string) {
    const tok = (overrideToken ?? payToken).trim();
    if (overrideToken) setPayToken(overrideToken);
    setLoadingPay(true);
    setPayError(null);
    try {
      const res = await fetch("/api/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipient,
          amountUsd: Number(amountUsd),
          tokenQuery: tok,
          label: merchantLabel,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Checkout generation failed");
      setCheckout(json as PayCheckoutResult);
    } catch (e) {
      setPayError(e instanceof Error ? e.message : "Could not create checkout");
    } finally {
      setLoadingPay(false);
    }
  }

  async function fillMyPhantomWallet() {
    const provider = window.solana || window.solflare;
    if (!provider) {
      setPayError("Install Phantom or Solflare to auto-fill your wallet, or paste any Solana address.");
      return;
    }
    try {
      const res = await provider.connect();
      setRecipient(res.publicKey.toString());
    } catch {
      setPayError("Wallet connection cancelled.");
    }
  }

  const blinkTokenParam = report?.token.mintAddress || report?.token.symbol || "BONK";
  const blinkActionUrl = `${origin}/api/actions/guard?token=${encodeURIComponent(blinkTokenParam)}`;
  const dialToUrl = `https://dial.to/?action=${encodeURIComponent(`solana-action:${blinkActionUrl}`)}`;
  const blinkIconPreview = report
    ? `/api/blink-icon?verdict=${encodeURIComponent(report.verdict)}&symbol=${encodeURIComponent(
        report.token.symbol
      )}&score=${report.safetyScore}`
    : "/api/blink-icon?verdict=SAFE&symbol=BONK&score=90";

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f8fb] text-slate-900">
      {/* Clean Consumer Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm shadow-emerald-600/25">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-slate-900">
                  BlinkGuard
                </span>
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  SOLANA CONSUMER SHIELD
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Plain-English safety checks, shareable Blinks & pay-with-any-token checkout
              </p>
            </div>
          </div>

          <a
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-lime-300 bg-lime-50 px-3 py-1 text-xs font-semibold text-lime-800 hover:bg-lime-100 transition"
          >
            <Sparkles className="h-3.5 w-3.5 text-lime-600" />
            CoinGecko {report?.tier === "pro" ? "Analyst Pro" : "Live API"}
          </a>
        </div>

        {/* 4 Friendly Consumer Tabs */}
        <div className="mx-auto max-w-5xl px-4 pb-3 sm:px-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-2xl bg-slate-100 p-1">
            {[
              { id: "shield" as const, label: "Before You Buy", icon: ShieldCheck },
              { id: "blink" as const, label: "Solana Blink Card", icon: Zap },
              { id: "pay" as const, label: "Pay With Any Token", icon: QrCode },
              { id: "wallet" as const, label: "Check My Wallet", icon: Wallet },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setTab(item.id);
                    if (item.id === "wallet" && !walletXray && !loadingWallet) {
                      void runWalletXray(walletQuery);
                    }
                  }}
                  className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs sm:text-sm font-bold transition ${
                    active
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? "text-emerald-600" : "text-slate-400"}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 space-y-6">
        {/* ============================================================ */}
        {/* TAB 1: BEFORE YOU BUY — PLAIN-ENGLISH SAFETY SHIELD */}
        {/* ============================================================ */}
        {tab === "shield" && (
          <div className="space-y-6">
            {/* Search Box */}
            <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  Check any Solana token before you buy
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  No confusing charts or crypto jargon. Paste a ticker or address for an instant
                  Green, Yellow, or Red safety answer.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runCheck();
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Type BONK, JUP, WIF, TRUMP or paste any Solana mint address…"
                    className="w-full rounded-2xl border border-slate-300 bg-slate-50 pl-10 pr-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loadingGuard}
                  className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white hover:bg-emerald-700 transition disabled:opacity-50 shadow-sm"
                >
                  {loadingGuard ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  {loadingGuard ? "Checking…" : "Check Safety"}
                </button>
              </form>

              {/* Quick Trending Vibe Deck */}
              {initialTrending.length > 0 && (
                <div className="pt-1">
                  <div className="mb-2 text-xs font-semibold text-slate-500">
                    Trending on Solana right now (tap to scan):
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {initialTrending.slice(0, 6).map((item) => (
                      <button
                        key={item.poolAddress}
                        onClick={() => runCheck(item.mintAddress || item.poolAddress)}
                        className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-emerald-400 hover:bg-emerald-50 transition"
                      >
                        <span>{item.symbol}</span>
                        <span
                          className={`font-mono ${
                            item.change24h >= 0 ? "text-emerald-600" : "text-rose-600"
                          }`}
                        >
                          {item.change24h >= 0 ? "+" : ""}
                          {item.change24h.toFixed(1)}%
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {guardError && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-700">
                {guardError}
              </div>
            )}

            {loadingGuard && (
              <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center shadow-sm">
                <Loader2 className="mx-auto h-8 w-8 animate-spin text-emerald-600" />
                <p className="mt-3 text-sm font-semibold text-slate-700">
                  Checking Solana Mainnet permissions, whale concentration & live pool cash…
                </p>
              </div>
            )}

            {report && !loadingGuard && (
              <div className="space-y-5">
                {/* Big Traffic-Light Verdict Card */}
                <section
                  className={`rounded-3xl border-2 p-6 shadow-sm ${
                    report.verdict === "SAFE"
                      ? "border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-white"
                      : report.verdict === "CAUTION"
                      ? "border-amber-300 bg-gradient-to-br from-amber-50 via-white to-white"
                      : "border-rose-300 bg-gradient-to-br from-rose-50 via-white to-white"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div
                        className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm ${
                          report.verdict === "SAFE"
                            ? "bg-emerald-600"
                            : report.verdict === "CAUTION"
                            ? "bg-amber-500"
                            : "bg-rose-600"
                        }`}
                      >
                        {report.verdict === "SAFE" ? (
                          <ShieldCheck className="h-7 w-7" />
                        ) : report.verdict === "CAUTION" ? (
                          <AlertTriangle className="h-7 w-7" />
                        ) : (
                          <ShieldAlert className="h-7 w-7" />
                        )}
                      </div>

                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-3 py-0.5 text-xs font-extrabold uppercase tracking-wide text-white ${
                              report.verdict === "SAFE"
                                ? "bg-emerald-600"
                                : report.verdict === "CAUTION"
                                ? "bg-amber-500"
                                : "bg-rose-600"
                            }`}
                          >
                            {report.verdict}
                          </span>
                          <span className="font-mono text-xs font-bold text-slate-600">
                            Safety Score: {report.safetyScore} / 100
                          </span>
                        </div>
                        <h2 className="mt-1.5 text-2xl font-extrabold text-slate-900">
                          {report.headline}
                        </h2>
                        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
                          {report.plainSummary}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end font-mono tabular-nums">
                      <div className="text-xl font-extrabold text-slate-900">
                        {fmtUsd(report.token.priceUsd, false)}
                      </div>
                      <div
                        className={`text-xs font-bold ${
                          report.token.priceChange24h >= 0 ? "text-emerald-600" : "text-rose-600"
                        }`}
                      >
                        {report.token.priceChange24h >= 0 ? "+" : ""}
                        {report.token.priceChange24h.toFixed(1)}% (24h)
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        {report.token.dexName} · {fmtUsd(report.token.reserveUsd)} Liq
                      </div>
                    </div>
                  </div>

                  {/* Action Bar */}
                  <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-slate-200/80 pt-4">
                    <button
                      onClick={() => setTab("blink")}
                      className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 transition"
                    >
                      <Zap className="h-3.5 w-3.5 text-amber-400" /> Share as Solana Blink
                    </button>
                    {report.sampleSwapQuote && (
                      <a
                        href={report.sampleSwapQuote.jupiterUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 transition"
                      >
                        Safe Swap on Jupiter <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button
                      onClick={() => {
                        setPayToken(report.token.symbol);
                        setTab("pay");
                        generateCheckout(report.token.mintAddress || report.token.symbol);
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-slate-400 transition"
                    >
                      <QrCode className="h-3.5 w-3.5" /> Accept {report.token.symbol} via Solana Pay
                    </button>
                  </div>
                </section>

                {/* 5 Plain-English Q&A Cards */}
                <section className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                  {report.checks.map((chk) => (
                    <div
                      key={chk.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex items-start gap-3"
                    >
                      <div className="mt-0.5 shrink-0">
                        {chk.status === "safe" ? (
                          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                        ) : chk.status === "caution" ? (
                          <AlertTriangle className="h-5 w-5 text-amber-500" />
                        ) : (
                          <XCircle className="h-5 w-5 text-rose-600" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-500">{chk.question}</div>
                        <div className="mt-0.5 text-sm font-extrabold text-slate-900">
                          {chk.answer}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">{chk.detail}</p>
                        <div className="mt-2 inline-block rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-500">
                          Verified via {chk.source}
                        </div>
                      </div>
                    </div>
                  ))}

                  {/* Live 0.1 SOL Swap Preview Card */}
                  {report.sampleSwapQuote && (
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-sm flex flex-col justify-between">
                      <div>
                        <div className="text-xs font-semibold text-emerald-800">
                          Live Pre-Swap Preview (Jupiter Quote API)
                        </div>
                        <div className="mt-1 flex items-center gap-2 font-mono text-base font-extrabold text-slate-900 tabular-nums">
                          <span>0.1 SOL</span>
                          <ArrowRight className="h-4 w-4 text-emerald-600" />
                          <span>
                            {report.sampleSwapQuote.estimatedOutUi.toLocaleString(undefined, {
                              maximumFractionDigits: 4,
                            })}{" "}
                            {report.token.symbol}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-2 font-mono text-[11px] text-slate-600">
                          <span>Price Impact: {report.sampleSwapQuote.priceImpactPct}%</span>
                          {report.sampleSwapQuote.routeLabels.length > 0 && (
                            <span>
                              • Route: {report.sampleSwapQuote.routeLabels.slice(0, 2).join(" → ")}
                            </span>
                          )}
                        </div>
                      </div>
                      <a
                        href={report.sampleSwapQuote.jupiterUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline"
                      >
                        Open live swap on Jupiter <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 2: REAL SHAREABLE SOLANA BLINK STUDIO */}
        {/* ============================================================ */}
        {tab === "blink" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Live Blink Preview Card */}
            <div className="lg:col-span-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                  Live Solana Blink Preview (Actions v2.2.1)
                </span>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                  /actions.json LIVE
                </span>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 text-white shadow-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={blinkIconPreview}
                  alt="BlinkGuard Action Card"
                  className="h-60 w-full object-contain bg-slate-900 p-4"
                />
                <div className="p-4 space-y-2.5">
                  <div className="text-xs font-mono text-slate-400">
                    {origin.replace(/^https?:\/\//, "")}
                  </div>
                  <div className="text-base font-extrabold">
                    {report
                      ? `${report.verdict === "SAFE" ? "🟢 SAFE" : report.verdict === "CAUTION" ? "🟡 CAUTION" : "🔴 DANGER"} · ${report.token.symbol} (${report.safetyScore}/100) — BlinkGuard`
                      : "🟢 SAFE · BONK — BlinkGuard"}
                  </div>
                  <p className="text-xs leading-relaxed text-slate-300">
                    {report?.plainSummary ||
                      "Check any Solana token safety score, liquidity, and mint/freeze permissions right inside a Blink."}
                  </p>
                  <div className="pt-2 grid grid-cols-1 gap-2">
                    <a
                      href={dialToUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 transition"
                    >
                      Test Live on Dialect Blink Inspector (dial.to){" "}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* Blink Share Controls */}
            <div className="lg:col-span-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  Share this Safety Card as a Live Solana Blink
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Anyone with Phantom, Backpack, or Dialect can inspect live CoinGecko safety data
                  and stamp a verified safety check directly on Solana Mainnet from a single URL.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">
                  1. Solana Actions Endpoint URL
                </label>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={blinkActionUrl}
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-xs text-slate-700"
                  />
                  <button
                    onClick={() => copy("blinkUrl", blinkActionUrl)}
                    className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    {copiedKey === "blinkUrl" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">
                  2. Dialect Blink Share Link (Paste on X / Telegram)
                </label>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={dialToUrl}
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-xs text-slate-700"
                  />
                  <button
                    onClick={() => copy("dialUrl", dialToUrl)}
                    className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    {copiedKey === "dialUrl" ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy Blink
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-1.5">
                <div className="font-bold text-slate-800">How this Solana Blink works:</div>
                <p>
                  • <code>GET /actions.json</code> advertises BlinkGuard rules with full Solana
                  Actions v2.2.1 CORS headers.
                </p>
                <p>
                  • <code>GET /api/actions/guard?token=...</code> pulls live CoinGecko Analyst Pro
                  liquidity + Top-10 holders + Solana RPC mint/freeze status.
                </p>
                <p>
                  • <code>POST /api/actions/guard</code> builds a real serialized Solana Mainnet
                  Memo Proof transaction for Phantom/Backpack to sign.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 3: PAY WITH ANY TOKEN — SOLANA PAY QR CHECKOUT */}
        {/* ============================================================ */}
        {tab === "pay" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Checkout Builder Form */}
            <div className="lg:col-span-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  Pay With ANY Solana Token
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Price items in USD, let customers pay in any safe Solana token using live
                  CoinGecko FX rates — while automatically blocking illiquid or frozen rug tokens.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  generateCheckout();
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Amount (USD $)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="100000"
                      value={amountUsd}
                      onChange={(e) => setAmountUsd(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 font-mono text-sm font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Merchant / Store Name
                    </label>
                    <input
                      type="text"
                      value={merchantLabel}
                      onChange={(e) => setMerchantLabel(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-600">
                      Merchant Receiving Solana Wallet
                    </label>
                    <button
                      type="button"
                      onClick={fillMyPhantomWallet}
                      className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline"
                    >
                      <Wallet className="h-3 w-3" /> Use My Phantom
                    </button>
                  </div>
                  <input
                    type="text"
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 font-mono text-xs text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">
                    Customer Payment Token (Ticker or Any Solana Mint)
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {["SOL", "USDC", "BONK", "JUP", "WIF", "TRUMP"].map((sym) => (
                      <button
                        type="button"
                        key={sym}
                        onClick={() => generateCheckout(sym)}
                        className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                          payToken.toUpperCase() === sym
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {sym}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={payToken}
                    onChange={(e) => setPayToken(e.target.value)}
                    placeholder="Or paste any long-tail Solana token mint…"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 font-mono text-xs text-slate-800"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loadingPay}
                  className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-700 transition disabled:opacity-50"
                >
                  {loadingPay ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <QrCode className="h-4 w-4" />
                  )}
                  {loadingPay ? "Calculating CoinGecko FX & Safety…" : "Generate Solana Pay QR"}
                </button>
              </form>

              {payError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                  {payError}
                </div>
              )}
            </div>

            {/* Live Solana Pay QR Receipt */}
            <div className="lg:col-span-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col items-center justify-center text-center space-y-4">
              {checkout ? (
                <>
                  <div
                    className={`w-full rounded-2xl border p-3 text-left text-xs font-semibold flex items-start gap-2 ${
                      checkout.merchantSafety.verdict === "SAFE"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : checkout.merchantSafety.verdict === "CAUTION"
                        ? "border-amber-200 bg-amber-50 text-amber-800"
                        : "border-rose-300 bg-rose-50 text-rose-800"
                    }`}
                  >
                    {checkout.merchantSafety.allowed ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-extrabold uppercase">
                        Merchant Safety Gate: {checkout.merchantSafety.verdict}
                      </div>
                      <div className="mt-0.5 font-normal">{checkout.merchantSafety.reason}</div>
                    </div>
                  </div>

                  {checkout.merchantSafety.allowed ? (
                    <>
                      <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-inner">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={checkout.qrDataUrl}
                          alt="Solana Pay QR Code"
                          className="h-56 w-56"
                        />
                      </div>

                      <div>
                        <div className="text-xs font-semibold text-slate-500">
                          Scan with Phantom, Solflare, or Solana Seeker
                        </div>
                        <div className="mt-1 font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
                          {checkout.token.tokenAmountUi.toLocaleString()} {checkout.token.symbol}
                        </div>
                        <div className="mt-0.5 font-mono text-xs text-slate-500">
                          ${checkout.amountUsd.toFixed(2)} USD @{" "}
                          {fmtUsd(checkout.token.priceUsd, false)} / {checkout.token.symbol}
                        </div>
                      </div>

                      <div className="w-full flex gap-2">
                        <button
                          onClick={() => copy("solpay", checkout.solanaPayUri)}
                          className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                        >
                          {copiedKey === "solpay" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy Solana Pay URI
                        </button>
                        <a
                          href={checkout.solanaPayUri}
                          className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                        >
                          Open Wallet App <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </>
                  ) : (
                    <div className="py-10 space-y-2">
                      <ShieldAlert className="mx-auto h-12 w-12 text-rose-500" />
                      <div className="text-base font-extrabold text-rose-700">
                        Checkout Blocked to Protect Merchant
                      </div>
                      <p className="max-w-sm text-xs text-slate-500">
                        BlinkGuard automatically refuses QR settlement for tokens with insufficient
                        pool liquidity or active freeze authority. Pick a verified liquid token like
                        SOL, USDC, BONK, or JUP.
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-400">
                  Fill out the checkout form to generate a live Solana Pay QR code.
                </p>
              )}
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 4: CHECK MY WALLET — CONSUMER PORTFOLIO RUG & RENT X-RAY */}
        {/* ============================================================ */}
        {tab === "wallet" && (
          <div className="space-y-6">
            <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                    Check Any Solana Wallet for Hidden Scam Dust &amp; Locked SOL Rent
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Read-only X-Ray (zero signatures required): scans SPL Token &amp; Token-2022
                    accounts on Solana Mainnet and cross-checks liquidity via CoinGecko Analyst Pro.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={scanMyPhantomWallet}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition"
                >
                  <Wallet className="h-3.5 w-3.5" /> Scan My Phantom Wallet
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runWalletXray();
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  value={walletQuery}
                  onChange={(e) => setWalletQuery(e.target.value)}
                  placeholder="Paste any Solana wallet address..."
                  className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-xs sm:text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loadingWallet}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white hover:bg-emerald-700 transition disabled:opacity-50"
                >
                  {loadingWallet ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  Run Wallet X-Ray
                </button>
              </form>

              {walletErr && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
                  {walletErr}
                </div>
              )}
            </section>

            {walletXray && (
              <div className="space-y-5">
                {/* Summary Banner */}
                <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                        Live Mainnet Wallet Verdict
                      </div>
                      <h3 className="text-lg font-extrabold text-slate-900 mt-0.5">
                        {walletXray.headline}
                      </h3>
                    </div>
                    <span className="rounded-full bg-slate-100 px-3 py-1 font-mono text-xs font-bold text-slate-700">
                      {walletXray.solBalance.toFixed(2)} SOL Balance
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
                      <div className="text-[11px] font-semibold text-emerald-700">Verified Liquid</div>
                      <div className="mt-1 text-2xl font-extrabold text-emerald-900">
                        {walletXray.safeCount}
                      </div>
                      <div className="text-[11px] text-emerald-700/80">Healthy DEX pools</div>
                    </div>
                    <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5">
                      <div className="text-[11px] font-semibold text-rose-700">Suspicious / Dust</div>
                      <div className="mt-1 text-2xl font-extrabold text-rose-900">
                        {walletXray.dangerCount}
                      </div>
                      <div className="text-[11px] text-rose-700/80">Unlisted or &lt;$1K liq</div>
                    </div>
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
                      <div className="text-[11px] font-semibold text-amber-800">Reclaimable SOL Rent</div>
                      <div className="mt-1 text-2xl font-extrabold text-amber-950">
                        +{walletXray.reclaimableSol.toFixed(4)}
                      </div>
                      <div className="text-[11px] text-amber-800/80">
                        {walletXray.emptyAccounts} empty accounts (~${walletXray.reclaimableUsd.toFixed(2)})
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                      <div className="text-[11px] font-semibold text-slate-600">SPL / Token-2022</div>
                      <div className="mt-1 text-2xl font-extrabold text-slate-900">
                        {walletXray.splCount} / {walletXray.token2022Count}
                      </div>
                      <div className="text-[11px] text-slate-500">Total token accounts</div>
                    </div>
                  </div>
                </section>

                {/* Holdings List (Tap any token to inspect in Before You Buy Shield!) */}
                <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-extrabold text-slate-900">
                      Top Wallet Holdings — Click Any Token to Run Full 5-Question Safety Check
                    </h4>
                    <span className="text-[11px] text-slate-500">
                      Showing {walletXray.holdings.length} active mints
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {walletXray.holdings.map((h) => (
                      <div
                        key={h.mint}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-extrabold text-slate-900">{h.symbol}</span>
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              {h.program}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                h.verdict === "SAFE"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : h.verdict === "CAUTION"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-rose-100 text-rose-800"
                              }`}
                            >
                              {h.verdict}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">{h.plainReason}</p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div className="text-xs font-mono font-bold text-slate-900">
                              {h.valueUsd !== null ? fmtUsd(h.valueUsd, false) : "No Market"}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              Bal: {h.balanceUi.toLocaleString("en-US")}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setTab("shield");
                              void runCheck(h.mint);
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-emerald-400 hover:text-emerald-700 transition"
                          >
                            Inspect <ArrowRight className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Required CoinGecko Attribution Footer */}
      <footer className="border-t border-slate-200 bg-white py-5">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-slate-500 sm:px-6">
          <div>
            <strong className="text-slate-800">BlinkGuard</strong> · Built for{" "}
            <span>Long Tail: Consumer Apps with CoinGecko Data (Superteam Earn)</span>
          </div>
          <a
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-lime-300 bg-lime-50 px-3 py-1 font-mono text-[11px] font-bold text-lime-800 hover:bg-lime-100"
          >
            Powered by CoinGecko API ↗
          </a>
        </div>
      </footer>
    </div>
  );
}

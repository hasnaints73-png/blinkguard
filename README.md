# BlinkGuard — Plain-English Solana Safety Shield, Blinks & Pay-With-Any-Token

**Built for [Long Tail: Consumer Apps with CoinGecko Data](https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data) on Superteam Earn.**

- **Live Web App:** https://blinkguard-sigma.vercel.app/
- **Live Solana Blink (`dial.to`):** https://dial.to/?action=solana-action%3Ahttps%3A%2F%2Fblinkguard-sigma.vercel.app%2Fapi%2Factions%2Fguard%3Ftoken%3DBONK
- **Data Attribution:** Powered by [CoinGecko API](https://www.coingecko.com/en/api) (Analyst Pro) + Solana Mainnet RPC + Jupiter Quote API
- **Security:** Zero client-side keys, Cloudflare `security-audit` hardened (fail-closed RPC/merchant gates, rate-limited Solana Actions v2.2.1, 32-byte `PublicKey` validation, XML-escaped sandboxed SVG)

BlinkGuard turns dense long-tail Solana DEX & security telemetry from the **CoinGecko Analyst Pro API** and **Solana Mainnet RPC** into four zero-jargon consumer flows:

1. **Before You Buy (Plain-English Safety Shield)**
   - Paste any Solana ticker (`BONK`, `JUP`, `WIF`, `TRUMP`) or mint/pool address → instant **GREEN / YELLOW / RED** traffic-light card answering 5 plain-English questions:
     - *Can the creator print infinite new tokens?* (Solana Mainnet RPC `mintAuthority`)
     - *Can anyone freeze your wallet?* (Solana Mainnet RPC `freezeAuthority`)
     - *Do the top 10 wallets own too much?* (**CoinGecko Analyst Pro `top_holders`**)
     - *Is there enough cash in the pool to sell easily?* (CoinGecko On-Chain pool reserve)
     - *How battle-tested is this pool?* (Pool age & 24h unique traders)
   - Includes a live **0.1 SOL → Token Jupiter Quote API** pre-swap preview with price impact and DEX route.

2. **Live Shareable Solana Blink (`GET /actions.json` + `GET/POST /api/actions/guard`)**
   - Fully compliant with **Solana Actions v2.2.1** (`X-Action-Version: 2.2.1`, `X-Blockchain-Ids`, CORS).
   - Paste `https://blinkguard-sigma.vercel.app/api/actions/guard?token=BONK` into **Dialect (`dial.to`)** or X to inspect live CoinGecko safety cards and sign a real serialized **Solana Mainnet Memo Proof Transaction** (`@solana/web3.js`).

3. **Pay With ANY Token — Solana Pay QR Checkout (`/api/pay`)**
   - Merchants enter a USD price and Solana wallet; customers pay in **any safe Solana token** priced live via CoinGecko FX rates.
   - Built-in **Merchant Safety Gate** automatically blocks QR settlement for tokens with `< $25,000` liquidity or active Freeze Authority, and generates a scannable **Solana Pay URI + QR code** for Phantom, Solflare, and Solana Seeker.

4. **Check My Wallet — Plain-English SPL + Token-2022 Rug & SOL Rent X-Ray (`/api/wallet-xray`)**
   - Read-only consumer portfolio scan (Phantom connect or watch-only address paste — zero signatures required): audits both classic **SPL Token** and **Token-2022** accounts on Solana Mainnet RPC, cross-checks active holdings via **CoinGecko Analyst Pro `/onchain/networks/solana/tokens/multi/{mints}`** to separate liquid assets from unsolicited scam airdrop dust, and calculates exact **Reclaimable SOL Rent** from empty zero-balance token accounts.

---

## CoinGecko API Endpoints Used

- `GET /onchain/networks/solana/tokens/{mint}/top_holders?holders=10` *(Analyst Pro)*
- `GET /onchain/networks/solana/tokens/{mint}/pools?include=base_token,dex`
- `GET /onchain/networks/solana/pools/{pool}?include=base_token,dex`
- `GET /onchain/search/pools?network=solana&include=base_token,dex`
- `GET /onchain/networks/solana/trending_pools?include=base_token,dex`
- `GET /simple/price?ids=solana&vs_currencies=usd`

## Security Hardening
- Bounded 200-entry LRU cache with 5-minute max-stale ceiling, per-IP sliding-window rate limiting, strict base58 & length validation, CSP + `X-Frame-Options: DENY` on consumer pages, and sanitized HTTP 500 error handling.

---

## Local Setup

```bash
npm install
cp .env.example .env.local
# Add COINGECKO_API_KEY in .env.local (never commit .env.local!)
npm run dev
```

*Data powered by [CoinGecko API](https://www.coingecko.com/en/api).*

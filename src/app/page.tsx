import {
  buildPayWithAnyTokenCheckout,
  getConsumerTrendingFeed,
  inspectTokenForConsumer,
} from "@/lib/guard-engine";
import { BlinkGuardApp } from "@/components/BlinkGuardApp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [trendingRes, reportRes, checkoutRes] = await Promise.allSettled([
    getConsumerTrendingFeed(),
    inspectTokenForConsumer("BONK"),
    buildPayWithAnyTokenCheckout({
      recipient: "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg",
      amountUsd: 15,
      tokenQuery: "SOL",
      label: "Solana Coffee Co.",
    }),
  ]);

  return (
    <BlinkGuardApp
      initialTrending={trendingRes.status === "fulfilled" ? trendingRes.value : []}
      initialReport={reportRes.status === "fulfilled" ? reportRes.value : null}
      initialCheckout={checkoutRes.status === "fulfilled" ? checkoutRes.value : null}
    />
  );
}

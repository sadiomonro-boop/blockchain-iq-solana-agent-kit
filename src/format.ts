/**
 * Human-readable summaries and the morning digest.
 *
 * These are pure functions over the API envelopes — no network, no
 * wallet — so they are unit-testable and reusable by any agent that
 * holds the data. The digest is the creative core of this integration:
 * it turns two paid calls (brief $0.01 + event-risk $0.05) into one
 * decision-ready morning note instead of dumping two JSON blobs on
 * the caller.
 */

import type {
  BriefEnvelope,
  EventRiskEnvelope,
  MorningDigestResult,
  SampleEnvelope,
} from "./types.js";
import { DIGEST_PRICE_USD } from "./constants.js";

const sign = (n: number): string => (n >= 0 ? "+" : "");

/** One-line-per-coin human summary of a brief, for the calling agent. */
export function formatBriefSummary(brief: BriefEnvelope): string {
  const { data } = brief;
  const lines: string[] = [
    `Market brief as of ${data.asOf} (source: ${brief.source}).`,
  ];
  for (const c of data.coins) {
    lines.push(
      `${c.symbol.toUpperCase()} $${c.price} (${sign(c.change24h)}${c.change24h}% 24h, ` +
        `${sign(c.change7d)}${c.change7d}% 7d, ${sign(c.change30d)}${c.change30d}% 30d, rank #${c.marketCapRank})`,
    );
  }
  if (data.events.length > 0) {
    lines.push(`Upcoming events (${data.events.length}):`);
    for (const e of data.events) {
      lines.push(
        `- ${e.date} ${e.time} — ${e.title} [${e.category}, importance ${e.importance}]`,
      );
    }
  }
  if (data.flags.length > 0) {
    lines.push(`Risk flags (${data.flags.length}):`);
    for (const f of data.flags) lines.push(`- ${f}`);
  }
  return lines.join("\n");
}

/** Human summary of an event-risk calendar, for the calling agent. */
export function formatEventRiskSummary(eventRisk: EventRiskEnvelope): string {
  const { data } = eventRisk;
  const lines: string[] = [
    `Event risk from ${data.from} over ${data.days} day(s): ${data.events.length} scheduled event(s), ` +
      `${data.highImportance} high-importance (source: ${eventRisk.source}).`,
  ];
  for (const e of data.events) {
    const when = e.time ? `${e.date} ${e.time}` : e.date;
    lines.push(
      `- ${when} — ${e.title} [${e.category}, ${e.region}, importance ${e.importance}]`,
    );
  }
  return lines.join("\n");
}

/** Human summary of the free sample (Bitcoin network activity). */
export function formatSampleSummary(sample: SampleEnvelope): string {
  const d = sample.data;
  return [
    `Free sample — ${d.title} (${d.chain}) as of ${d.asOf}.`,
    `- Transactions: ${d.transactions.value.toLocaleString("en-US")} ${d.transactions.unit} (${d.transactions.basis})`,
    `- Active addresses: ${d.activeAddresses.value.toLocaleString("en-US")} ${d.activeAddresses.unit} (${d.activeAddresses.basis})`,
    `- Fees: ${d.fees.value} ${d.fees.unit} (${d.fees.basis})`,
    `Credit: ${sample.credit}`,
  ].join("\n");
}

/** Whole days from today (UTC) until an event date (YYYY-MM-DD). */
function daysUntil(dateStr: string, todayUtc: Date): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const eventDay = Date.UTC(y, m - 1, d);
  const todayDay = Date.UTC(
    todayUtc.getUTCFullYear(),
    todayUtc.getUTCMonth(),
    todayUtc.getUTCDate(),
  );
  return Math.round((eventDay - todayDay) / 86_400_000);
}

function whenPhrase(dateStr: string, time: string | null, todayUtc: Date): string {
  const days = daysUntil(dateStr, todayUtc);
  const clock = time ? ` at ${time} ET` : "";
  if (days <= 0) return `today${clock}`;
  if (days === 1) return `tomorrow${clock}`;
  return `in ${days} days (${dateStr}${clock})`;
}

export type DigestStance = "CALM" | "WATCH" | "CAUTIOUS";

/**
 * Build the morning digest from a brief and an event-risk calendar.
 *
 * Stance rules (documented, deterministic — an agent can quote them):
 * - CAUTIOUS: a high-importance event lands in the next 48h AND a
 *   majority of the majors are down over 24h.
 * - WATCH: exactly one of those two is true.
 * - CALM: neither — no high-importance event in the next 48h and at
 *   most half the majors down 24h.
 *
 * `now` is injectable so tests can pin the countdowns.
 */
export function buildDigest(
  brief: BriefEnvelope,
  eventRisk: EventRiskEnvelope,
  now: Date = new Date(),
): Pick<MorningDigestResult, "digest" | "stance"> {
  const coins = [...brief.data.coins];
  const by24h = [...coins].sort((a, b) => b.change24h - a.change24h);
  const best = by24h[0];
  const worst = by24h[by24h.length - 1];
  const downCount = coins.filter((c) => c.change24h < 0).length;

  const high = eventRisk.data.events
    .filter((e) => e.importance >= 3)
    .sort((a, b) => a.date.localeCompare(b.date));
  const high48 = high.filter((e) => daysUntil(e.date, now) <= 2);
  const nextHigh = high[0] ?? null;
  const upcoming = [...eventRisk.data.events]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 3);

  const majorityDown = downCount > coins.length / 2;
  let stance: DigestStance = "CALM";
  if (high48.length > 0 && majorityDown) stance = "CAUTIOUS";
  else if (high48.length > 0 || majorityDown) stance = "WATCH";

  const stanceLine =
    stance === "CALM"
      ? "CALM — no high-importance event in the next 48h and the majors are mixed."
      : stance === "WATCH"
        ? high48.length > 0
          ? `WATCH — ${high48.length} high-importance event(s) in the next 48h.`
          : `WATCH — ${downCount} of ${coins.length} majors down over 24h.`
        : `CAUTIOUS — ${high48.length} high-importance event(s) in the next 48h and ${downCount} of ${coins.length} majors down 24h.`;

  const lines: string[] = [
    `Morning digest — ${brief.data.asOf.slice(0, 10)} | stance: ${stanceLine}`,
    "",
    "Market:",
  ];
  for (const c of coins) {
    lines.push(
      `  ${c.symbol.toUpperCase()} $${c.price} (${sign(c.change24h)}${c.change24h}% 24h, ${sign(c.change7d)}${c.change7d}% 7d)`,
    );
  }
  if (best && worst && coins.length > 1) {
    lines.push(
      `Movers (24h): best ${best.symbol.toUpperCase()} ${sign(best.change24h)}${best.change24h}%, ` +
        `worst ${worst.symbol.toUpperCase()} ${sign(worst.change24h)}${worst.change24h}%.`,
    );
  }
  lines.push("", "Calendar:");
  if (nextHigh) {
    lines.push(
      `  Next high-importance event: ${nextHigh.title} — ${whenPhrase(nextHigh.date, nextHigh.time, now)} ` +
        `[${nextHigh.category}, ${nextHigh.region}].`,
    );
  } else {
    lines.push("  No high-importance events in the window.");
  }
  for (const e of upcoming) {
    lines.push(
      `  - ${e.date}${e.time ? ` ${e.time}` : ""} — ${e.title} [importance ${e.importance}]`,
    );
  }
  if (brief.data.flags.length > 0) {
    lines.push("", "Risk flags:");
    for (const f of brief.data.flags) lines.push(`  - ${f}`);
  }
  lines.push(
    "",
    `Cost: $${DIGEST_PRICE_USD.toFixed(2)} ` +
      `(brief $0.01 + event-risk $0.05, USDC on Solana).`,
  );
  return { digest: lines.join("\n"), stance };
}

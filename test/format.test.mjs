import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDigest,
  formatBriefSummary,
  formatEventRiskSummary,
  formatSampleSummary,
} from "../dist/format.js";
import { briefEnvelope, eventRiskEnvelope, sampleEnvelope } from "./fixtures.mjs";

// Pin "today" so countdowns are deterministic.
const NOW = new Date("2026-11-28T12:00:00.000Z");

test("brief summary lists coins, events and flags", () => {
  const s = formatBriefSummary(briefEnvelope);
  assert.match(s, /SOL \$140 \(\+3\.2% 24h/);
  assert.match(s, /Consumer Price Index/);
  assert.match(s, /Risk flags \(1\)/);
});

test("event-risk summary lists events with times", () => {
  const s = formatEventRiskSummary(eventRiskEnvelope);
  assert.match(s, /2 scheduled event\(s\), 1 high-importance/);
  assert.match(s, /2026-11-30 08:30 — Consumer Price Index \(CPI\)/);
  assert.match(s, /2026-12-02 — FOMC minutes/);
});

test("sample summary reports the three metrics", () => {
  const s = formatSampleSummary(sampleEnvelope);
  assert.match(s, /Transactions: 696,976/);
  assert.match(s, /Active addresses: 708,988/);
  assert.match(s, /Fees: 2\.79 BTC/);
});

test("digest is CAUTIOUS when a high event is near and majors are down", () => {
  // 3 of 4 coins down 24h + CPI (importance 3) on 2026-11-30, 2 days out.
  const downBrief = {
    ...briefEnvelope,
    data: {
      ...briefEnvelope.data,
      coins: briefEnvelope.data.coins.map((c) =>
        c.symbol === "sol" ? { ...c, change24h: -1 } : c,
      ),
    },
  };
  const { stance, digest } = buildDigest(downBrief, eventRiskEnvelope, NOW);
  assert.equal(stance, "CAUTIOUS");
  assert.match(digest, /stance: CAUTIOUS/);
  assert.match(digest, /Movers \(24h\): best BTC \+1\.5%, worst XRP -1\.2%/);
  assert.match(digest, /Next high-importance event: Consumer Price Index \(CPI\) — in 2 days/);
  assert.match(digest, /Cost: \$0\.06/);
});

test("digest is WATCH when only the calendar is hot", () => {
  const { stance } = buildDigest(briefEnvelope, eventRiskEnvelope, NOW);
  // Only 2 of 4 down, but CPI in 2 days -> WATCH.
  assert.equal(stance, "WATCH");
});

test("digest is CALM with no near high event and mixed majors", () => {
  const farEvents = {
    ...eventRiskEnvelope,
    data: {
      ...eventRiskEnvelope.data,
      events: eventRiskEnvelope.data.events.map((e) => ({
        ...e,
        date: "2026-12-20",
        importance: 1,
      })),
      highImportance: 0,
    },
  };
  const { stance, digest } = buildDigest(briefEnvelope, farEvents, NOW);
  assert.equal(stance, "CALM");
  assert.match(digest, /No high-importance events in the window/);
});

test("digest phrases today/tomorrow countdowns", () => {
  const todayEvent = {
    ...eventRiskEnvelope,
    data: {
      ...eventRiskEnvelope.data,
      events: [
        { ...eventRiskEnvelope.data.events[0], date: "2026-11-28", time: "14:00" },
      ],
      highImportance: 1,
    },
  };
  const { digest } = buildDigest(briefEnvelope, todayEvent, NOW);
  assert.match(digest, /today at 14:00 ET/);
});

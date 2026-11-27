import test from "node:test";
import assert from "node:assert/strict";
import { BlockchainIqClient } from "../dist/client.js";
import {
  BRIEF_URL,
  EVENT_RISK_URL,
  SAMPLE_URL,
  briefEnvelope,
  eventRiskEnvelope,
  jsonResponse,
  paymentResponseHeader,
  sampleEnvelope,
  stubFetch,
} from "./fixtures.mjs";

function okRoutes() {
  return stubFetch({
    [BRIEF_URL]: () =>
      jsonResponse(200, briefEnvelope, {
        "payment-response": paymentResponseHeader,
      }),
    [EVENT_RISK_URL]: () =>
      jsonResponse(200, eventRiskEnvelope, {
        "payment-response": paymentResponseHeader,
      }),
    [SAMPLE_URL]: () => jsonResponse(200, sampleEnvelope),
  });
}

test("getSample returns the sample with a summary (free)", async () => {
  const fetchImpl = okRoutes();
  const client = new BlockchainIqClient({ fetchImpl });
  const { summary, sample } = await client.getSample();
  assert.equal(sample.data.chain, "btc");
  assert.equal(sample.data.transactions.value, 696976);
  assert.match(summary, /Bitcoin Network/);
  assert.deepEqual(fetchImpl.calls, [SAMPLE_URL]);
});

test("getBrief returns brief + summary + settlement proof", async () => {
  const client = new BlockchainIqClient({ fetchImpl: okRoutes() });
  const result = await client.getBrief();
  assert.equal(result.priceUsd, 0.01);
  assert.equal(result.brief.data.coins.length, 4);
  assert.match(result.summary, /SOL \$140/);
  assert.equal(result.settlement.success, true);
  assert.match(result.settlement.transaction, /^5TestSig/);
  assert.equal(
    result.settlement.network,
    "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
  );
});

test("getEventRisk validates params and builds the query string", async () => {
  const fetchImpl = okRoutes();
  const client = new BlockchainIqClient({ fetchImpl });
  const result = await client.getEventRisk({ days: 14, minImportance: 2 });
  assert.equal(result.priceUsd, 0.05);
  assert.equal(result.eventRisk.data.events.length, 2);
  assert.ok(
    fetchImpl.calls[0].includes("days=14") &&
      fetchImpl.calls[0].includes("minImportance=2"),
  );
  await assert.rejects(client.getEventRisk({ days: 0 }), /days must be/);
  await assert.rejects(client.getEventRisk({ days: 91 }), /days must be/);
  await assert.rejects(client.getEventRisk({ minImportance: 4 }), /minImportance/);
});

test("getMorningDigest fuses both calls with one proof per leg", async () => {
  const fetchImpl = okRoutes();
  const client = new BlockchainIqClient({ fetchImpl });
  const digest = await client.getMorningDigest({ days: 7 });
  assert.equal(digest.totalPriceUsd, 0.06);
  assert.equal(digest.legs.length, 2);
  assert.deepEqual(
    digest.legs.map((l) => l.resource),
    ["brief", "event-risk"],
  );
  assert.ok(["CALM", "WATCH", "CAUTIOUS"].includes(digest.stance));
  assert.match(digest.digest, /Morning digest/);
  assert.match(digest.digest, /Cost: \$0\.06/);
  assert.equal(fetchImpl.calls.length, 2);
});

test("HTTP errors surface the status and body, never a silent charge", async () => {
  const fetchImpl = stubFetch({
    [BRIEF_URL]: () => jsonResponse(500, { error: "boom" }),
  });
  const client = new BlockchainIqClient({ fetchImpl });
  await assert.rejects(client.getBrief(), /HTTP 500.*boom/);
});

test("malformed envelopes are rejected", async () => {
  const noCoins = stubFetch({
    [BRIEF_URL]: () => jsonResponse(200, { data: { coins: "nope" } }),
  });
  await assert.rejects(
    new BlockchainIqClient({ fetchImpl: noCoins }).getBrief(),
    /no data\.coins/,
  );
  const badJson = stubFetch({
    [SAMPLE_URL]: () =>
      new Response("{not json", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  });
  await assert.rejects(
    new BlockchainIqClient({ fetchImpl: badJson }).getSample(),
    /non-JSON/,
  );
});

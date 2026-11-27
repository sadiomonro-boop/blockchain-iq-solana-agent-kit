import test from "node:test";
import assert from "node:assert/strict";
import { executeAction } from "solana-agent-kit";
import {
  createBlockchainIqAgent,
  getLangchainTools,
  getVercelAITools,
} from "../dist/agent.js";
import { BlockchainIqClient } from "../dist/client.js";
import {
  BRIEF_URL,
  EVENT_RISK_URL,
  SAMPLE_URL,
  briefEnvelope,
  eventRiskEnvelope,
  jsonResponse,
  sampleEnvelope,
  stubFetch,
} from "./fixtures.mjs";

function stubbedAgent() {
  const fetchImpl = stubFetch({
    [BRIEF_URL]: () => jsonResponse(200, briefEnvelope),
    [EVENT_RISK_URL]: () => jsonResponse(200, eventRiskEnvelope),
    [SAMPLE_URL]: () => jsonResponse(200, sampleEnvelope),
  });
  const client = new BlockchainIqClient({ fetchImpl });
  return createBlockchainIqAgent({ client });
}

test("agent registers all four Blockchain IQ actions", () => {
  const { agent, actionNames, ephemeralWallet } = stubbedAgent();
  assert.deepEqual(actionNames, [
    "get_sample",
    "get_brief",
    "get_event_risk",
    "get_morning_digest",
  ]);
  assert.equal(agent.actions.length, 4);
  assert.equal(ephemeralWallet, true); // no SOLANA_PRIVATE_KEY in tests
  assert.ok(agent.actions.every((a) => a.schema && a.handler));
});

test("actions run end to end through executeAction (mocked API)", async () => {
  const { agent } = stubbedAgent();
  const find = (name) => agent.actions.find((a) => a.name === name);

  const sample = await executeAction(find("get_sample"), agent, {});
  assert.equal(sample.sample.data.chain, "btc");

  const brief = await executeAction(find("get_brief"), agent, {});
  assert.equal(brief.priceUsd, 0.01);
  assert.equal(brief.brief.data.coins[2].symbol, "sol");

  const risk = await executeAction(find("get_event_risk"), agent, { days: 7 });
  assert.equal(risk.priceUsd, 0.05);

  const digest = await executeAction(find("get_morning_digest"), agent, {});
  assert.equal(digest.totalPriceUsd, 0.06);
  assert.match(digest.digest, /Morning digest/);
});

test("action schemas reject bad input (kit returns an error object)", async () => {
  const { agent } = stubbedAgent();
  const risk = agent.actions.find((a) => a.name === "get_event_risk");
  // executeAction never throws: validation failures come back as
  // { status: "error", code: "VALIDATION_ERROR", ... }.
  const tooBig = await executeAction(risk, agent, { days: 500 });
  assert.equal(tooBig.status, "error");
  assert.equal(tooBig.code, "VALIDATION_ERROR");
  const extra = await executeAction(risk, agent, { days: 7, surprise: 1 });
  assert.equal(extra.status, "error");
  assert.equal(extra.code, "VALIDATION_ERROR");
  // And the handler itself throws when called directly.
  await assert.rejects(risk.handler(agent, { days: 500 }));
});

test("LangChain and Vercel AI tool adapters expose the four actions", () => {
  const { agent } = stubbedAgent();
  const lcTools = getLangchainTools(agent);
  assert.equal(lcTools.length, 4);
  assert.deepEqual(
    lcTools.map((t) => t.name).sort(),
    ["get_brief", "get_event_risk", "get_morning_digest", "get_sample"],
  );
  const vercelTools = getVercelAITools(agent);
  assert.equal(Object.keys(vercelTools).length, 4);
});

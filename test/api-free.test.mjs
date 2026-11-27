import test from "node:test";
import assert from "node:assert/strict";
import { BlockchainIqClient } from "../dist/client.js";

/**
 * Live check against the real free sample endpoint. No wallet, no
 * payment — just proof the client speaks the live API's shape.
 * Skipped automatically when the network is unavailable.
 */
test("live free sample endpoint returns the documented shape", async () => {
  const client = new BlockchainIqClient();
  let result;
  try {
    result = await client.getSample();
  } catch (err) {
    test.skip(`live sample unreachable: ${err.message}`);
    return;
  }
  assert.equal(result.sample.data.chain, "btc");
  assert.equal(typeof result.sample.data.transactions.value, "number");
  assert.equal(typeof result.sample.data.activeAddresses.value, "number");
  assert.equal(typeof result.sample.data.fees.value, "number");
  assert.match(result.summary, /Bitcoin Network/);
});

/**
 * Demo: run one Blockchain IQ action through the Solana Agent Kit agent.
 *
 * Usage:
 *   node scripts/demo.mjs sample       # FREE, no wallet needed
 *   node scripts/demo.mjs brief        # $0.01 USDC on Solana
 *   node scripts/demo.mjs event-risk   # $0.05 USDC on Solana
 *   node scripts/demo.mjs digest       # $0.06 USDC on Solana
 *
 * Paid modes need SOLANA_PRIVATE_KEY (base58 secret key of a wallet
 * holding a little USDC on Solana mainnet). A paid call can take a
 * minute or two while the facilitator settles it — be patient.
 * Optional: SOLANA_RPC_URL (default: public mainnet RPC).
 *
 * This script goes through the agent's registered actions
 * (executeAction), exactly as an LLM-driven agent would.
 */
import { executeAction } from "solana-agent-kit";
import { createBlockchainIqAgent } from "../dist/index.js";

const mode = process.argv[2] ?? "sample";
const MODES = {
  sample: { action: "get_sample", input: {}, cost: "FREE" },
  brief: { action: "get_brief", input: {}, cost: "$0.01 USDC on Solana" },
  "event-risk": {
    action: "get_event_risk",
    input: { days: 7 },
    cost: "$0.05 USDC on Solana",
  },
  digest: {
    action: "get_morning_digest",
    input: { days: 7 },
    cost: "$0.06 USDC on Solana",
  },
};

if (!MODES[mode]) {
  console.error(`Unknown mode "${mode}". Use: ${Object.keys(MODES).join(" | ")}`);
  process.exit(2);
}
const { action: actionName, input, cost } = MODES[mode];

const { agent, payerAddress, ephemeralWallet, actionNames } =
  createBlockchainIqAgent();
console.log(`Agent payer: ${payerAddress}${ephemeralWallet ? " (ephemeral demo wallet — paid actions will refuse)" : ""}`);
console.log(`Registered actions: ${actionNames.join(", ")}`);
console.log(`Running ${actionName} (${cost})...`);

const action = agent.actions.find((a) => a.name === actionName);
if (!action) throw new Error(`Action ${actionName} not registered.`);

const started = Date.now();
const result = await executeAction(action, agent, input);
console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
if (result.digest) console.log(`\n${result.digest}\n`);
if (result.summary) console.log(`\n${result.summary}\n`);
console.log(JSON.stringify(result, null, 2));

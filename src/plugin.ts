/**
 * Solana Agent Kit plugin for the Blockchain IQ x402 API.
 *
 * Registers four actions on a SolanaAgentKit instance (via
 * `agent.use(blockchainIqPlugin())`):
 *
 * - `get_sample` — FREE. Bitcoin network activity for one day. No
 *   wallet needed; the way to verify the integration before paying.
 * - `get_brief` — $0.01 USDC on Solana. Market brief: BTC, ETH, SOL,
 *   XRP with 24h/7d/30d moves, events in the next 48h, risk flags.
 * - `get_event_risk` — $0.05 USDC on Solana. Scheduled market-moving
 *   events for the next N days (default 7, up to 90).
 * - `get_morning_digest` — $0.06 USDC on Solana (both calls). Fuses
 *   the brief and the calendar into one readable morning note with a
 *   stance (CALM / WATCH / CAUTIOUS), biggest movers, and the next
 *   high-importance event — the creative core of this plugin.
 *
 * Every paid action returns its settlement proof (Solana transaction
 * signature, payer, network) alongside the data, so the calling agent
 * can always show what was paid and where it settled.
 */

import type { Action, Plugin } from "solana-agent-kit";
import { z } from "zod";
import { BlockchainIqClient } from "./client.js";
import type { BlockchainIqClientOptions } from "./client.js";

export const GetSampleSchema = z.object({}).strict();

export const GetBriefSchema = z.object({}).strict();

export const GetEventRiskSchema = z
  .object({
    /** Window length in days (1–90). Defaults to 7. */
    days: z.number().int().min(1).max(90).default(7),
    /** Lowest importance to include (1–3). Defaults to 1. */
    minImportance: z.number().int().min(1).max(3).default(1),
  })
  .strict();

export const GetMorningDigestSchema = z
  .object({
    /** Event window in days (1–90). Defaults to 7. */
    days: z.number().int().min(1).max(90).default(7),
  })
  .strict();

export interface BlockchainIqPluginOptions extends BlockchainIqClientOptions {
  /**
   * Use an already-built client instead of building one from the
   * options. Tests pass a client wired to a stub fetch here.
   */
  client?: BlockchainIqClient;
}

/**
 * Build the plugin. The client is built from the options (private key
 * from `privateKey` or SOLANA_PRIVATE_KEY) and shared by all four
 * actions; the paying fetch is created lazily on the first paid call,
 * so `get_sample` works with no wallet at all.
 */
export function blockchainIqPlugin(
  options: BlockchainIqPluginOptions = {},
): Plugin {
  const client = options.client ?? new BlockchainIqClient(options);

  const getSampleAction: Action = {
    name: "get_sample",
    similes: [
      "free sample",
      "test the Blockchain IQ API",
      "Bitcoin network activity",
    ],
    description:
      "Fetch the FREE Blockchain IQ sample: Bitcoin network activity " +
      "(transactions, active addresses, fees) for its latest single day. " +
      "Costs nothing and needs no wallet — use it to verify the " +
      "integration before any paid call. Returns the sample JSON plus a " +
      "one-line summary.",
    examples: [
      [
        { input: {}, output: { summary: "Free sample — Bitcoin Network ..." }, explanation: "Free sample, no parameters." },
      ],
    ],
    schema: GetSampleSchema,
    handler: async (_agent, input) => {
      GetSampleSchema.parse(input ?? {});
      return client.getSample();
    },
  };

  const getBriefAction: Action = {
    name: "get_brief",
    similes: [
      "market brief",
      "crypto market brief",
      "get prices",
      "what is the market doing",
    ],
    description:
      "Fetch the Blockchain IQ crypto market brief: BTC, ETH, SOL and XRP " +
      "prices with 24h/7d/30d moves, scheduled macro and crypto events in " +
      "the next 48 hours, and short risk flags. One call costs $0.01 in " +
      "USDC on Solana, paid via x402 (the facilitator submits the " +
      "transaction). No input parameters. Returns the brief JSON, a " +
      "readable summary, and the settlement proof (transaction signature, " +
      "payer, network).",
    examples: [
      [
        { input: {}, output: { summary: "Market brief as of ...", priceUsd: 0.01 }, explanation: "Market brief, no parameters." },
      ],
    ],
    schema: GetBriefSchema,
    handler: async (_agent, input) => {
      GetBriefSchema.parse(input ?? {});
      return client.getBrief();
    },
  };

  const getEventRiskAction: Action = {
    name: "get_event_risk",
    similes: [
      "event risk",
      "economic calendar",
      "upcoming events",
      "what events are coming",
    ],
    description:
      "Fetch the Blockchain IQ event-risk calendar: scheduled " +
      "market-moving events for the next N days (default 7, up to 90) — " +
      "US data releases with release times, FOMC/ECB/BoJ decisions, " +
      "Treasury auctions and dated crypto and regulatory milestones, each " +
      "with importance 1–3 and an official source. One call costs $0.05 " +
      "in USDC on Solana, paid via x402. Optional inputs: days (1–90, " +
      "default 7) and minImportance (1–3, default 1). Returns the " +
      "calendar JSON, a readable summary, and the settlement proof.",
    examples: [
      [
        { input: { days: 7 }, output: { summary: "Event risk from ...", priceUsd: 0.05 }, explanation: "Events for the next 7 days." },
      ],
    ],
    schema: GetEventRiskSchema,
    handler: async (_agent, input) => {
      const parsed = GetEventRiskSchema.parse(input ?? {});
      return client.getEventRisk(parsed);
    },
  };

  const getMorningDigestAction: Action = {
    name: "get_morning_digest",
    similes: [
      "morning digest",
      "morning briefing",
      "daily digest",
      "market morning note",
    ],
    description:
      "Build a morning digest from the Blockchain IQ data: buys the $0.01 " +
      "market brief and the $0.05 event-risk calendar ($0.06 total, USDC " +
      "on Solana, paid via x402) and fuses them into one readable note — " +
      "a stance (CALM / WATCH / CAUTIOUS, with the rule that produced " +
      "it), per-coin prices, the biggest 24h movers, the next " +
      "high-importance event with its countdown, the next three events, " +
      "and the risk flags. Optional input: days (1–90, default 7) for the " +
      "event window. Returns the digest text plus both raw envelopes and " +
      "a settlement proof per paid leg.",
    examples: [
      [
        { input: {}, output: { digest: "Morning digest — ... | stance: ...", totalPriceUsd: 0.06 }, explanation: "Morning digest, default 7-day window." },
      ],
    ],
    schema: GetMorningDigestSchema,
    handler: async (_agent, input) => {
      const parsed = GetMorningDigestSchema.parse(input ?? {});
      return client.getMorningDigest(parsed);
    },
  };

  const actions: Action[] = [
    getSampleAction,
    getBriefAction,
    getEventRiskAction,
    getMorningDigestAction,
  ];

  return {
    name: "blockchain-iq",
    methods: {
      getSample: () => client.getSample(),
      getBrief: () => client.getBrief(),
      getEventRisk: (args?: { days?: number; minImportance?: number }) =>
        client.getEventRisk(args),
      getMorningDigest: (args?: { days?: number }) =>
        client.getMorningDigest(args),
    },
    actions,
    initialize(): void {
      // No agent-side setup needed: the client holds the wallet and
      // the paying fetch; actions call it directly.
    },
  };
}

/**
 * Client for the Blockchain IQ x402 API over the Solana payment rail.
 *
 * Four calls:
 * - `getSample()` — free, no wallet. Bitcoin network activity for one
 *   day. Use it to verify the integration before paying anything.
 * - `getBrief()` — $0.01 in USDC on Solana. Market brief.
 * - `getEventRisk(days, minImportance)` — $0.05. Event calendar.
 * - `getMorningDigest(days)` — $0.06 (both calls). The readable digest.
 *
 * Every paid call returns its settlement proof (Solana transaction
 * signature, payer, network) decoded from the PAYMENT-RESPONSE header,
 * so a caller can always show what was paid and where it settled.
 * A paid call that succeeds without a settlement proof throws instead
 * of returning silently-unproven data.
 */

import {
  BRIEF_PRICE_USD,
  BRIEF_URL,
  DIGEST_PRICE_USD,
  EVENT_RISK_PRICE_USD,
  EVENT_RISK_URL,
  SAMPLE_URL,
} from "./constants.js";
import { buildPayFetch, parseSettlementProof } from "./payment.js";
import type { PayFetchOptions } from "./payment.js";
import {
  buildDigest,
  formatBriefSummary,
  formatEventRiskSummary,
  formatSampleSummary,
} from "./format.js";
import type {
  BriefEnvelope,
  BriefResult,
  EventRiskEnvelope,
  EventRiskResult,
  MorningDigestResult,
  SampleEnvelope,
  SettlementProof,
} from "./types.js";

export interface BlockchainIqClientOptions extends PayFetchOptions {
  /**
   * Test seam: a fetch implementation to use for ALL calls (paid and
   * free). When set, no payment is attempted and no wallet is needed —
   * the injected fetch answers directly. Unit tests use this.
   */
  fetchImpl?: typeof fetch;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

async function readJson(res: Response, url: string): Promise<unknown> {
  const bodyText = await res.text();
  if (!res.ok) {
    // A 4xx/5xx response is never charged by the API.
    throw new Error(
      `Blockchain IQ call to ${url} failed with HTTP ${res.status}: ${bodyText.slice(0, 500)}`,
    );
  }
  try {
    return JSON.parse(bodyText);
  } catch {
    throw new Error(
      `Blockchain IQ call to ${url} returned non-JSON: ${bodyText.slice(0, 500)}`,
    );
  }
}

function requireSettlement(res: Response, url: string): SettlementProof {
  const settlement = parseSettlementProof(res.headers.get("payment-response"));
  if (!settlement) {
    throw new Error(
      `Paid call to ${url} succeeded but the response has no ` +
        "PAYMENT-RESPONSE header — the settlement proof (transaction " +
        "signature) is missing.",
    );
  }
  return settlement;
}

function validateBrief(parsed: unknown, url: string): BriefEnvelope {
  if (
    !isRecord(parsed) ||
    !isRecord(parsed.data) ||
    !Array.isArray(parsed.data.coins) ||
    !Array.isArray(parsed.data.events) ||
    !Array.isArray(parsed.data.flags) ||
    typeof parsed.data.asOf !== "string"
  ) {
    throw new Error(
      `Blockchain IQ brief response has no data.coins/events/flags: ${JSON.stringify(parsed).slice(0, 500)}`,
    );
  }
  for (const c of parsed.data.coins as unknown[]) {
    if (
      !isRecord(c) ||
      typeof c.symbol !== "string" ||
      typeof c.price !== "number" ||
      typeof c.change24h !== "number"
    ) {
      throw new Error(
        `Blockchain IQ brief coin is malformed: ${JSON.stringify(c).slice(0, 300)}`,
      );
    }
  }
  return parsed as unknown as BriefEnvelope;
}

function validateEventRisk(parsed: unknown, url: string): EventRiskEnvelope {
  if (
    !isRecord(parsed) ||
    !isRecord(parsed.data) ||
    !Array.isArray(parsed.data.events) ||
    typeof parsed.data.from !== "string" ||
    typeof parsed.data.days !== "number"
  ) {
    throw new Error(
      `Blockchain IQ event-risk response has no data.events: ${JSON.stringify(parsed).slice(0, 500)}`,
    );
  }
  for (const e of parsed.data.events as unknown[]) {
    if (
      !isRecord(e) ||
      typeof e.date !== "string" ||
      typeof e.title !== "string" ||
      typeof e.importance !== "number"
    ) {
      throw new Error(
        `Blockchain IQ event-risk event is malformed: ${JSON.stringify(e).slice(0, 300)}`,
      );
    }
  }
  return parsed as unknown as EventRiskEnvelope;
}

function validateSample(parsed: unknown, url: string): SampleEnvelope {
  if (
    !isRecord(parsed) ||
    !isRecord(parsed.data) ||
    typeof parsed.data.chain !== "string" ||
    !isRecord(parsed.data.transactions) ||
    !isRecord(parsed.data.activeAddresses) ||
    !isRecord(parsed.data.fees)
  ) {
    throw new Error(
      `Blockchain IQ sample response is malformed: ${JSON.stringify(parsed).slice(0, 500)}`,
    );
  }
  return parsed as unknown as SampleEnvelope;
}

export class BlockchainIqClient {
  private payFetchPromise: Promise<{ fetchWithPayment: typeof fetch; payerAddress: string }> | null = null;
  private readonly options: BlockchainIqClientOptions;
  private readonly plainFetch: typeof fetch;

  constructor(options: BlockchainIqClientOptions = {}) {
    this.options = options;
    // Test seam: injected fetch answers everything directly, no payment.
    this.plainFetch = options.fetchImpl ?? fetch;
  }

  /** Payer address, once the paying fetch has been built. */
  get payerAddress(): string | undefined {
    return this.payFetchPayer;
  }
  private payFetchPayer: string | undefined;

  /** Lazily build the paying fetch on the first paid call. */
  private async payFetch(): Promise<typeof fetch> {
    if (!this.payFetchPromise) {
      this.payFetchPromise = buildPayFetch(this.options).then((built) => {
        this.payFetchPayer = built.payerAddress;
        return built;
      });
    }
    const built = await this.payFetchPromise;
    return built.fetchWithPayment;
  }

  /** Free sample — Bitcoin network activity for one day. No wallet needed. */
  async getSample(): Promise<{ summary: string; sample: SampleEnvelope }> {
    const res = await this.plainFetch(SAMPLE_URL);
    const parsed = await readJson(res, SAMPLE_URL);
    const sample = validateSample(parsed, SAMPLE_URL);
    return { summary: formatSampleSummary(sample), sample };
  }

  /** Market brief — $0.01 in USDC on Solana. */
  async getBrief(): Promise<BriefResult> {
    const pay = this.options.fetchImpl
      ? this.plainFetch
      : await this.payFetch();
    let res: Response;
    try {
      res = await pay(BRIEF_URL);
    } catch (err) {
      throw new Error(
        `Blockchain IQ brief call failed before a response (no payment was settled): ${(err as Error).message}`,
      );
    }
    const parsed = await readJson(res, BRIEF_URL);
    const brief = validateBrief(parsed, BRIEF_URL);
    const settlement = this.options.fetchImpl
      ? parseSettlementProof(res.headers.get("payment-response")) ??
        ({ success: true, transaction: "(test mode — no payment)", network: "test" } as SettlementProof)
      : requireSettlement(res, BRIEF_URL);
    return {
      summary: formatBriefSummary(brief),
      brief,
      settlement,
      priceUsd: BRIEF_PRICE_USD,
    };
  }

  /**
   * Event-risk calendar — $0.05 in USDC on Solana.
   * `days` 1–90 (default 7); `minImportance` 1–3 (default 1).
   */
  async getEventRisk(args: { days?: number; minImportance?: number } = {}): Promise<EventRiskResult> {
    const days = args.days ?? 7;
    const minImportance = args.minImportance ?? 1;
    if (!Number.isInteger(days) || days < 1 || days > 90) {
      throw new Error(`days must be an integer 1–90, got ${days}.`);
    }
    if (![1, 2, 3].includes(minImportance)) {
      throw new Error(`minImportance must be 1, 2 or 3, got ${minImportance}.`);
    }
    const url = new URL(EVENT_RISK_URL);
    url.searchParams.set("days", String(days));
    url.searchParams.set("minImportance", String(minImportance));
    const pay = this.options.fetchImpl
      ? this.plainFetch
      : await this.payFetch();
    let res: Response;
    try {
      res = await pay(url.toString());
    } catch (err) {
      throw new Error(
        `Blockchain IQ event-risk call failed before a response (no payment was settled): ${(err as Error).message}`,
      );
    }
    const parsed = await readJson(res, url.toString());
    const eventRisk = validateEventRisk(parsed, url.toString());
    const settlement = this.options.fetchImpl
      ? parseSettlementProof(res.headers.get("payment-response")) ??
        ({ success: true, transaction: "(test mode — no payment)", network: "test" } as SettlementProof)
      : requireSettlement(res, url.toString());
    return {
      summary: formatEventRiskSummary(eventRisk),
      eventRisk,
      settlement,
      priceUsd: EVENT_RISK_PRICE_USD,
    };
  }

  /**
   * Morning digest — brief + event-risk ($0.06 total) fused into one
   * readable note with a stance (CALM / WATCH / CAUTIOUS). The two
   * paid calls run in parallel; each stays under the $0.05 cap.
   */
  async getMorningDigest(args: { days?: number } = {}): Promise<MorningDigestResult> {
    const days = args.days ?? 7;
    const [briefResult, eventRiskResult] = await Promise.all([
      this.getBrief(),
      this.getEventRisk({ days }),
    ]);
    const { digest, stance } = buildDigest(briefResult.brief, eventRiskResult.eventRisk);
    return {
      digest,
      stance,
      brief: briefResult.brief,
      eventRisk: eventRiskResult.eventRisk,
      legs: [
        { resource: "brief", priceUsd: BRIEF_PRICE_USD, settlement: briefResult.settlement },
        { resource: "event-risk", priceUsd: EVENT_RISK_PRICE_USD, settlement: eventRiskResult.settlement },
      ],
      totalPriceUsd: DIGEST_PRICE_USD,
    };
  }
}

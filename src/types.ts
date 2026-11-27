/**
 * Response shapes of the Blockchain IQ x402 API.
 *
 * Field lists follow the catalog's documented `returns` for each
 * resource (GET https://www.blockchainiq.co/api/x402/v1). Unknown
 * extra fields are ignored; every field we use is validated at runtime
 * in client.ts before it is trusted.
 */

export interface BriefCoin {
  coinId: string;
  symbol: string;
  price: number;
  change24h: number;
  change7d: number;
  change30d: number;
  marketCapRank: number;
  /** "biq" = Blockchain IQ's own DEX-pool price, "coingecko" otherwise. */
  priceSource?: string;
}

export interface BriefEvent {
  date: string;
  /** US Eastern HH:MM. */
  time: string;
  title: string;
  category: string;
  importance: number;
}

export interface BriefData {
  asOf: string;
  coins: BriefCoin[];
  events: BriefEvent[];
  flags: string[];
}

export interface BriefEnvelope {
  source: string;
  disclaimer: string;
  terms: string;
  flagCount: number;
  eventCount: number;
  data: BriefData;
}

export interface EventRiskEvent {
  id: string;
  date: string;
  /** US Eastern HH:MM, or null when the release time is not fixed. */
  time: string | null;
  category: string;
  region: string;
  title: string;
  /** 1 (low) to 3 (high). */
  importance: number;
  firm: boolean;
  source: string;
  sourceUrl: string;
}

export interface EventRiskData {
  from: string;
  days: number;
  events: EventRiskEvent[];
  highImportance: number;
}

export interface EventRiskEnvelope {
  source: string;
  disclaimer: string;
  terms: string;
  count: number;
  data: EventRiskData;
}

export interface SampleMetric {
  value: number;
  unit: string;
  basis: string;
}

export interface SampleData {
  chain: string;
  dashboardSlug: string;
  title: string;
  asOf: string;
  transactions: SampleMetric;
  activeAddresses: SampleMetric;
  fees: SampleMetric;
  refreshedAt: string;
}

export interface SampleEnvelope {
  source: string;
  disclaimer: string;
  terms: string;
  note: string;
  credit: string;
  data: SampleData;
}

/** Settlement proof decoded from a call's PAYMENT-RESPONSE header. */
export interface SettlementProof {
  success: boolean;
  payer?: string;
  /** Solana transaction signature — the evidence a claim needs. */
  transaction: string;
  network: string;
  /** Amount settled, in atomic USDC units (6 decimals), when reported. */
  amount?: string;
}

export interface BriefResult {
  summary: string;
  brief: BriefEnvelope;
  settlement: SettlementProof;
  priceUsd: number;
}

export interface EventRiskResult {
  summary: string;
  eventRisk: EventRiskEnvelope;
  settlement: SettlementProof;
  priceUsd: number;
}

/** One paid resource inside a digest, with its own settlement proof. */
export interface DigestLeg {
  resource: "brief" | "event-risk";
  priceUsd: number;
  settlement: SettlementProof;
}

export interface MorningDigestResult {
  /** The readable digest text — the part an agent pastes or reads out. */
  digest: string;
  /** "CALM" | "WATCH" | "CAUTIOUS" — see buildDigest in format.ts. */
  stance: string;
  brief: BriefEnvelope;
  eventRisk: EventRiskEnvelope;
  legs: DigestLeg[];
  totalPriceUsd: number;
}

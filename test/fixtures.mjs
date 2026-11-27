/**
 * Shared fixtures for the mocked tests: canned API envelopes shaped
 * like the real ones (see the catalog examples), plus a stub fetch
 * that answers each URL from a table. No network, no wallet, no payment.
 */
import { encodePaymentResponseHeader } from "@x402/core/http";

export const BRIEF_URL = "https://www.blockchainiq.co/api/x402/v1/brief";
export const EVENT_RISK_URL =
  "https://www.blockchainiq.co/api/x402/v1/event-risk";
export const SAMPLE_URL = "https://www.blockchainiq.co/api/x402/v1/sample";

export const briefEnvelope = {
  source: "Blockchain IQ",
  disclaimer: "Market data and analysis, not investment advice.",
  terms: "https://www.blockchainiq.co/terms",
  flagCount: 1,
  eventCount: 1,
  data: {
    asOf: "2026-11-28T07:00:00.000Z",
    coins: [
      { coinId: "bitcoin", symbol: "btc", price: 90000, change24h: 1.5, change7d: -2.0, change30d: -8.0, marketCapRank: 1, priceSource: "coingecko" },
      { coinId: "ethereum", symbol: "eth", price: 3000, change24h: -0.5, change7d: -3.0, change30d: -12.0, marketCapRank: 2, priceSource: "coingecko" },
      { coinId: "solana", symbol: "sol", price: 140, change24h: 3.2, change7d: 5.0, change30d: -20.0, marketCapRank: 5, priceSource: "coingecko" },
      { coinId: "ripple", symbol: "xrp", price: 2.1, change24h: -1.2, change7d: -1.0, change30d: -5.0, marketCapRank: 4, priceSource: "biq" },
    ],
    events: [
      { date: "2026-11-30", time: "08:30", title: "Consumer Price Index (CPI)", category: "Macro", importance: 3 },
    ],
    flags: ["1 high-importance event in the next 48h: Consumer Price Index (CPI) (2026-11-30 08:30 ET)"],
  },
};

export const eventRiskEnvelope = {
  source: "Blockchain IQ",
  disclaimer: "Market data and analysis, not investment advice.",
  terms: "https://www.blockchainiq.co/terms",
  count: 2,
  data: {
    from: "2026-11-28",
    days: 7,
    events: [
      { id: "fred:1:2026-11-30", date: "2026-11-30", time: "08:30", category: "Macro", region: "US", title: "Consumer Price Index (CPI)", importance: 3, firm: true, source: "FRED", sourceUrl: "https://fred.stlouisfed.org/releases/calendar" },
      { id: "fed:1:2026-12-02", date: "2026-12-02", time: null, category: "Monetary", region: "US", title: "FOMC minutes", importance: 2, firm: true, source: "Federal Reserve", sourceUrl: "https://www.federalreserve.gov/" },
    ],
    highImportance: 1,
  },
};

export const sampleEnvelope = {
  source: "Blockchain IQ",
  disclaimer: "Market data and analysis, not investment advice.",
  terms: "https://www.blockchainiq.co/terms",
  note: "Free sample. Paid resources require x402 payment — see /api/x402/v1.",
  credit: "Source: AWS Public Blockchain Data (Bitcoin), aggregated by Blockchain IQ.",
  data: {
    chain: "btc",
    dashboardSlug: "bitcoin-network",
    title: "Bitcoin Network",
    asOf: "2026-11-27",
    transactions: { value: 696976, unit: "count", basis: "total for the UTC day" },
    activeAddresses: { value: 708988, unit: "count", basis: "distinct addresses" },
    fees: { value: 2.79, unit: "BTC", basis: "total for the UTC day" },
    refreshedAt: "2026-11-27T17:00:46.413Z",
  },
};

/** A realistic PAYMENT-RESPONSE header for a $0.01 Solana settlement. */
export const paymentResponseHeader = encodePaymentResponseHeader({
  success: true,
  transaction: "5TestSig1111111111111111111111111111111111111111111111111111",
  network: "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
  payer: "TestPayer1111111111111111111111111111111111",
  amount: "10000",
});

/**
 * Build a stub fetch. `routes` maps a URL prefix to a responder that
 * returns { status, body, headers? }. Records every URL it was called
 * with on `stub.calls`.
 */
export function stubFetch(routes) {
  const calls = [];
  const stub = async (input) => {
    const url = String(input);
    calls.push(url);
    for (const [prefix, respond] of Object.entries(routes)) {
      if (url.startsWith(prefix)) return respond(url);
    }
    return jsonResponse(404, { error: `no stub route for ${url}` });
  };
  stub.calls = calls;
  return stub;
}

export function jsonResponse(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

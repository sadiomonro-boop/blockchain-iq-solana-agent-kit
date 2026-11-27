/**
 * Constants for the Blockchain IQ x402 API, Solana payment rail.
 *
 * All values below are public payment terms published by the API itself
 * (see the catalog at https://www.blockchainiq.co/api/x402/v1): the
 * Solana mainnet CAIP-2 id, the USDC mint, and the payee address. No
 * secret lives here — the only credential is the agent's own Solana
 * private key, read from the SOLANA_PRIVATE_KEY environment variable.
 */

/** Base URL of the Blockchain IQ x402 API. */
export const API_BASE_URL = "https://www.blockchainiq.co/api/x402/v1";

/** Catalog (free). Lists every resource, its price and its parameters. */
export const CATALOGUE_URL = `${API_BASE_URL}`;
/** Free sample (Bitcoin network activity). No payment, for testing. */
export const SAMPLE_URL = `${API_BASE_URL}/sample`;
/** Market brief: BTC, ETH, SOL, XRP + 48h events + risk flags. $0.01. */
export const BRIEF_URL = `${API_BASE_URL}/brief`;
/** Event-risk calendar: scheduled market-moving events. $0.05. */
export const EVENT_RISK_URL = `${API_BASE_URL}/event-risk`;

/** Solana mainnet, CAIP-2 identifier used by x402 v2. */
export const SOLANA_MAINNET = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
/** USDC mint on Solana mainnet (6 decimals). */
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
/** The payee named by the API's payment terms. */
export const BLOCKCHAIN_IQ_PAY_TO =
  "473o2o4QaubXvvAFr9jikTCEirA6xhpzMSBxJpbTocLf";
/** USDC has 6 decimals on Solana. */
export const USDC_DECIMALS = 6;

/** Price of one brief call, in USDC. */
export const BRIEF_PRICE_USD = 0.01;
/** Price of one event-risk call, in USDC. */
export const EVENT_RISK_PRICE_USD = 0.05;
/** Price of one morning digest (brief + event-risk), in USDC. Literal, not a sum — 0.01 + 0.05 is 0.060000000000000005 in floats. */
export const DIGEST_PRICE_USD = 0.06;

/**
 * Hard per-payment cap, in USDC base units. No single payment this
 * integration ever signs may exceed $0.05 — the price of the most
 * expensive resource it buys. Enforced twice: by the x402 spend
 * controls and by the payment policy filter in payment.ts.
 */
export const MAX_AMOUNT_PER_PAYMENT_BASE_UNITS = 50_000n; // $0.05
/** Same cap, in whole USDC, for the x402 spend controls. */
export const MAX_AMOUNT_PER_PAYMENT_USD = 0.05;

/** Default Solana mainnet RPC (public). Override with SOLANA_RPC_URL. */
export const DEFAULT_SOLANA_RPC_URL = "https://api.mainnet-beta.solana.com";

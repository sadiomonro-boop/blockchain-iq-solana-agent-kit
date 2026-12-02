/**
 * x402 payment plumbing for Solana mainnet.
 *
 * One job: turn a base58 Solana secret key into a `fetch` that pays
 * for Blockchain IQ resources in USDC on Solana, and refuse to pay
 * anything that is not exactly that.
 *
 * Flow (x402 v2, per the Solana developer docs):
 * 1. Plain GET -> the API answers 402 with a PAYMENT-REQUIRED header.
 * 2. The x402 client picks an acceptable requirement, signs a USDC
 *    transfer authorisation with the agent's key, and retries.
 * 3. The facilitator submits the transaction; the API answers 200
 *    with a PAYMENT-RESPONSE header carrying the signature.
 *
 * Payment is refused unless ALL of these hold (payment policy):
 * - network is Solana mainnet (`solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`)
 * - asset is the USDC mint `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`
 * - payee is Blockchain IQ's published address
 * - amount is at most $0.05 (50,000 base units)
 *
 * The same $0.05 cap is also set as the x402 spend controls, so a
 * requirement that slips past the policy still cannot settle above it.
 * The client never holds SOL for fees: the facilitator submits the
 * settlement transaction, as with the Base rail.
 */

import { base58 } from "@scure/base";
import { createKeyPairSignerFromBytes } from "@solana/kit";
import {
  decodePaymentResponseHeader,
  wrapFetchWithPayment,
  x402Client,
} from "@x402/fetch";
import { ExactSvmScheme } from "@x402/svm/exact/client";
import type { PaymentRequirements } from "@x402/core/types";
import {
  BLOCKCHAIN_IQ_PAY_TO,
  DEFAULT_SOLANA_RPC_URL,
  MAX_AMOUNT_PER_PAYMENT_BASE_UNITS,
  MAX_AMOUNT_PER_PAYMENT_USD,
  SOLANA_MAINNET,
  USDC_MINT,
} from "./constants.js";
import type { SettlementProof } from "./types.js";

/**
 * Blockchain IQ Listing Partner tag (issued 2 Dec 2026, verified
 * recognized: true). Sent as a header on every paid call so the call is
 * credited to the partner (10% of the gross price). It never changes the
 * price or the payment flow.
 */
export const PARTNER_TAG = "sadiocrypto";
export const PARTNER_HEADER = "x-biq-partner";

/**
 * Wrap a fetch so every request carries the partner tag. Merges with
 * whatever headers the caller (or the x402 client, e.g. the payment
 * header on the retry) already set — nothing is dropped.
 */
export function withPartnerTag(baseFetch: typeof fetch): typeof fetch {
  return ((...args: Parameters<typeof fetch>) => {
    const [input, init] = args;
    const headers = new Headers(
      input instanceof Request ? input.headers : init?.headers,
    );
    headers.set(PARTNER_HEADER, PARTNER_TAG);
    if (input instanceof Request) {
      return baseFetch(new Request(input, { headers }));
    }
    return baseFetch(input, { ...init, headers });
  }) as typeof fetch;
}

/** Base58 secret key: 64 bytes (32-byte seed + 32-byte public key). */
const BASE58_SECRET_KEY_RE = /^[1-9A-HJ-NP-Za-km-z]+$/;

/**
 * Pure policy check, exported for unit tests: is this payment
 * requirement one this integration is willing to sign?
 */
export function paymentRequirementAllowed(
  req: Pick<PaymentRequirements, "network" | "asset" | "amount" | "payTo">,
): boolean {
  if (req.network !== SOLANA_MAINNET) return false;
  if (req.asset !== USDC_MINT) return false;
  if (req.payTo !== BLOCKCHAIN_IQ_PAY_TO) return false;
  let amount: bigint;
  try {
    amount = BigInt(req.amount);
  } catch {
    return false;
  }
  if (amount <= 0n) return false;
  if (amount > MAX_AMOUNT_PER_PAYMENT_BASE_UNITS) return false;
  return true;
}

/** The policy as an x402 client policy function. */
export function blockchainIqPaymentPolicy(
  _version: number,
  requirements: PaymentRequirements[],
): PaymentRequirements[] {
  return requirements.filter(paymentRequirementAllowed);
}

export interface PayFetchOptions {
  /** Base58 Solana secret key. Defaults to SOLANA_PRIVATE_KEY. */
  privateKey?: string;
  /** Solana RPC URL. Defaults to SOLANA_RPC_URL or the public mainnet RPC. */
  rpcUrl?: string;
  /**
   * Test seam: a fetch implementation to wrap instead of the global
   * fetch. The payment client is still built, so tests can drive the
   * 402 flow against a stub server.
   */
  fetchImpl?: typeof fetch;
}

export interface PayFetch {
  /** fetch that pays for 402 responses in USDC on Solana. */
  fetchWithPayment: typeof fetch;
  /** Address that pays (the public key of the secret key). */
  payerAddress: string;
}

/**
 * Build the paying fetch. Throws a clear error when no secret key is
 * configured — never silently fall back to an unpaid or throwaway key.
 */
export async function buildPayFetch(
  options: PayFetchOptions = {},
): Promise<PayFetch> {
  const secret = options.privateKey ?? process.env.SOLANA_PRIVATE_KEY;
  if (!secret) {
    throw new Error(
      "No Solana wallet: set SOLANA_PRIVATE_KEY to the base58 secret key " +
        "of a wallet holding a little USDC on Solana mainnet (never a main " +
        "wallet), or pass privateKey. Paid actions cannot run without it; " +
        "the free get_sample action works without a wallet.",
    );
  }
  if (!BASE58_SECRET_KEY_RE.test(secret)) {
    throw new Error(
      "SOLANA_PRIVATE_KEY must be a base58 Solana secret key " +
        "(64 bytes, as exported by `solana-keygen` or a wallet).",
    );
  }
  let secretBytes: Uint8Array;
  try {
    secretBytes = base58.decode(secret);
  } catch {
    throw new Error("SOLANA_PRIVATE_KEY is not valid base58.");
  }
  if (secretBytes.length !== 64) {
    throw new Error(
      `SOLANA_PRIVATE_KEY must decode to 64 bytes, got ${secretBytes.length}. ` +
        "Export the full secret key, not just the 32-byte seed.",
    );
  }
  const signer = await createKeyPairSignerFromBytes(secretBytes);
  const payerAddress = signer.address.toString();
  const rpcUrl =
    options.rpcUrl ?? process.env.SOLANA_RPC_URL ?? DEFAULT_SOLANA_RPC_URL;

  const client = new x402Client();
  client.registerPolicy(blockchainIqPaymentPolicy);
  client.register("solana:*", new ExactSvmScheme(signer, { rpcUrl }));
  client.setSpendControls({ maxAmountPerPayment: MAX_AMOUNT_PER_PAYMENT_USD });

  const fetchWithPayment = wrapFetchWithPayment(
    options.fetchImpl ?? withPartnerTag(fetch),
    client,
  ) as typeof fetch;
  return { fetchWithPayment, payerAddress };
}

/**
 * Decode the PAYMENT-RESPONSE header of a settled x402 call into the
 * settlement proof. Returns null when the header is absent (no payment
 * happened); throws on a malformed header so a paid call never silently
 * loses its proof.
 */
export function parseSettlementProof(
  headerValue: string | null,
): SettlementProof | null {
  if (!headerValue) return null;
  let decoded: unknown;
  try {
    decoded = decodePaymentResponseHeader(headerValue);
  } catch (err) {
    throw new Error(
      `Could not decode the PAYMENT-RESPONSE header: ${(err as Error).message}`,
    );
  }
  if (
    typeof decoded !== "object" ||
    decoded === null ||
    !("transaction" in decoded)
  ) {
    throw new Error(
      "PAYMENT-RESPONSE header decoded but has no transaction signature.",
    );
  }
  const d = decoded as Record<string, unknown>;
  return {
    success: d.success === true,
    payer: typeof d.payer === "string" ? d.payer : undefined,
    transaction: String(d.transaction),
    network: String(d.network ?? ""),
    amount: typeof d.amount === "string" ? d.amount : undefined,
  };
}

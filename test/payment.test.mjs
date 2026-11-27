import test from "node:test";
import assert from "node:assert/strict";
import bs58 from "bs58";
import { Keypair } from "@solana/web3.js";
import {
  blockchainIqPaymentPolicy,
  buildPayFetch,
  parseSettlementProof,
  paymentRequirementAllowed,
} from "../dist/payment.js";
import { paymentResponseHeader } from "./fixtures.mjs";

const SOL = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const PAY_TO = "473o2o4QaubXvvAFr9jikTCEirA6xhpzMSBxJpbTocLf";

const goodReq = {
  scheme: "exact",
  network: SOL,
  asset: USDC,
  amount: "10000",
  payTo: PAY_TO,
  maxTimeoutSeconds: 60,
  extra: {},
};

test("policy allows the exact Solana USDC requirement ($0.01)", () => {
  assert.equal(paymentRequirementAllowed(goodReq), true);
});

test("policy allows the $0.05 cap exactly", () => {
  assert.equal(
    paymentRequirementAllowed({ ...goodReq, amount: "50000" }),
    true,
  );
});

test("policy rejects everything that is not the Solana USDC rail", () => {
  assert.equal(
    paymentRequirementAllowed({ ...goodReq, network: "eip155:8453" }),
    false,
  );
  assert.equal(
    paymentRequirementAllowed({ ...goodReq, network: "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1" }),
    false,
  );
  assert.equal(
    paymentRequirementAllowed({ ...goodReq, asset: "So11111111111111111111111111111111111111112" }),
    false,
  );
  assert.equal(
    paymentRequirementAllowed({ ...goodReq, payTo: "SomebodyElse111111111111111111111111111111" }),
    false,
  );
  assert.equal(paymentRequirementAllowed({ ...goodReq, amount: "50001" }), false);
  assert.equal(paymentRequirementAllowed({ ...goodReq, amount: "0" }), false);
  assert.equal(paymentRequirementAllowed({ ...goodReq, amount: "not-a-number" }), false);
});

test("policy filter keeps only allowed requirements", () => {
  const kept = blockchainIqPaymentPolicy(2, [
    { ...goodReq, network: "eip155:8453" },
    { ...goodReq, amount: "100000" },
    goodReq,
  ]);
  assert.deepEqual(kept, [goodReq]);
});

test("parseSettlementProof decodes a real PAYMENT-RESPONSE header", () => {
  const proof = parseSettlementProof(paymentResponseHeader);
  assert.equal(proof.success, true);
  assert.equal(
    proof.transaction,
    "5TestSig1111111111111111111111111111111111111111111111111111",
  );
  assert.equal(proof.network, SOL);
  assert.equal(proof.amount, "10000");
});

test("parseSettlementProof returns null without a header, throws on garbage", () => {
  assert.equal(parseSettlementProof(null), null);
  assert.throws(() => parseSettlementProof("%%%not-base64%%%"), /Could not decode/);
  // Valid base64 but no transaction field.
  const noTx = Buffer.from(JSON.stringify({ success: true })).toString("base64");
  assert.throws(() => parseSettlementProof(noTx), /no transaction signature/);
});

test("buildPayFetch throws a clear error without a key", async () => {
  const prev = process.env.SOLANA_PRIVATE_KEY;
  delete process.env.SOLANA_PRIVATE_KEY;
  try {
    await assert.rejects(buildPayFetch({}), /SOLANA_PRIVATE_KEY/);
  } finally {
    if (prev !== undefined) process.env.SOLANA_PRIVATE_KEY = prev;
  }
});

test("buildPayFetch rejects malformed keys", async () => {
  await assert.rejects(buildPayFetch({ privateKey: "not base58!!!" }), /base58/);
  const short = bs58.encode(Keypair.generate().secretKey.slice(0, 32));
  await assert.rejects(buildPayFetch({ privateKey: short }), /64 bytes/);
});

test("buildPayFetch builds a paying fetch from a valid key (no network)", async () => {
  const key = bs58.encode(Keypair.generate().secretKey);
  const built = await buildPayFetch({ privateKey: key });
  assert.equal(typeof built.fetchWithPayment, "function");
  assert.match(built.payerAddress, /^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  assert.equal(
    built.payerAddress,
    Keypair.fromSecretKey(bs58.decode(key)).publicKey.toBase58(),
  );
});

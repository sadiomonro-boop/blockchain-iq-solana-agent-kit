# Blockchain IQ × Solana Agent Kit

A [Solana Agent Kit](https://github.com/sendaifun/solana-agent-kit) (SendAI)
plugin that lets an agent **buy crypto market data with USDC on Solana**
through the [Blockchain IQ x402 API](https://www.blockchainiq.co/api/x402/v1)
— no account, no API key, just a wallet with a little USDC.

Built for the **Blockchain IQ Happy Holidays Build Contest** (Solana Agent
Kit slot, $100 USDC). Entries close 25 Dec 2026 23:59 Central.

## What it does

Four actions, registered on a `SolanaAgentKit` instance:

| Action | Cost | What you get |
| --- | --- | --- |
| `get_sample` | **free** | Bitcoin network activity (transactions, active addresses, fees) for one day. No wallet needed. |
| `get_brief` | $0.01 USDC | Market brief: BTC, ETH, SOL, XRP with 24h/7d/30d moves, events in the next 48h, risk flags. |
| `get_event_risk` | $0.05 USDC | Scheduled market-moving events for the next N days (default 7, up to 90): US data releases, FOMC/ECB/BoJ decisions, Treasury auctions, crypto/regulatory milestones, each with importance 1–3 and an official source. |
| `get_morning_digest` | $0.06 USDC | **The point of this plugin.** Buys the brief + the calendar and fuses them into one readable morning note: a stance (CALM / WATCH / CAUTIOUS, with the rule that produced it), per-coin prices, the biggest 24h movers, the next high-importance event with its countdown, the next three events, and the risk flags. |

Every paid action returns its **settlement proof** (Solana transaction
signature, payer, network) alongside the data, so you can always show what
was paid and where it settled.

The actions are also exposed as LangChain tools (`getLangchainTools`) and
Vercel AI SDK tools (`getVercelAITools`).

## How a paid call works (x402 v2 on Solana)

1. The client GETs the resource. The API answers `402 Payment Required`
   with a `PAYMENT-REQUIRED` header listing the accepted payments.
2. The x402 client picks a requirement, signs a USDC transfer
   authorisation with the agent's key, and retries.
3. The facilitator submits the transaction; the API answers `200` with a
   `PAYMENT-RESPONSE` header carrying the transaction signature.

Payment rails (from the API catalog): Solana mainnet
(`solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`), USDC mint
`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`, payee
`473o2o4QaubXvvAFr9jikTCEirA6xhpzMSBxJpbTocLf`.

### Safety: what the client will and will not pay

- A payment policy allows **only** Solana mainnet + that USDC mint + that
  payee, and an amount of **at most $0.05** (50,000 base units) per payment.
- The same $0.05 cap is set as the x402 spend controls, so a requirement
  that slipped past the policy still could not settle above it.
- The client never holds SOL for fees: the facilitator submits the
  settlement transaction.
- The only credential is the agent's own Solana private key, read from the
  `SOLANA_PRIVATE_KEY` environment variable. **No secret is in this repo.**
  Use a dedicated wallet holding a little USDC, never a main wallet.

## Install

Requires Node.js 20+.

```bash
git clone https://github.com/sadiomonro-boop/blockchain-iq-solana-agent-kit.git
cd blockchain-iq-solana-agent-kit
npm install
npm run build
```

## Demo

```bash
# Free — no wallet, no payment. Verifies the integration end to end.
npm run demo

# Paid — needs SOLANA_PRIVATE_KEY (see below). Each takes a minute or
# two while the facilitator settles the payment.
npm run demo:brief       # $0.01
npm run demo:event-risk  # $0.05
npm run demo:digest      # $0.06 — the morning digest
```

### Wallet setup (paid modes only)

```bash
cp .env.example .env
# Edit .env: paste the base58 secret key of a Solana wallet funded with
# a little USDC on mainnet (~$0.10 covers a digest). Then:
export $(grep -v '^#' .env | xargs)   # or use direnv / your env loader
npm run demo:digest
```

The secret key is the standard 64-byte base58 export from `solana-keygen`
or a wallet. Without it, the agent is built with an ephemeral random
keypair: `get_sample` still works, and any paid action fails with a clear
"set SOLANA_PRIVATE_KEY" error instead of paying from a key nobody controls.

## Use it in code

```typescript
import { createBlockchainIqAgent, getLangchainTools } from "blockchain-iq-solana-agent-kit";

// Reads SOLANA_PRIVATE_KEY / SOLANA_RPC_URL from the environment.
const { agent, payerAddress, actionNames } = createBlockchainIqAgent();
console.log(`Paying from ${payerAddress}; actions: ${actionNames.join(", ")}`);

// LangChain tools for an LLM agent:
const tools = getLangchainTools(agent);

// ...or call an action directly:
import { executeAction } from "solana-agent-kit";
const digest = await executeAction(
  agent.actions.find((a) => a.name === "get_morning_digest")!,
  agent,
  { days: 7 },
);
console.log(digest.digest);
```

## Tests

```bash
npm test   # 27 tests: payment policy, settlement proofs, formatters,
           # client (mocked API), plugin wiring, plus one live check of
           # the free sample endpoint (no wallet, no payment)
```

## Project layout

```
src/
  constants.ts  public payment terms (network, mint, payee, prices, caps)
  payment.ts    x402 client: signer, policy filter, spend cap, proof parser
  client.ts     BlockchainIqClient: sample / brief / event-risk / digest
  format.ts     human summaries + the morning-digest builder (pure fns)
  plugin.ts     Solana Agent Kit plugin: the four actions + zod schemas
  agent.ts      createBlockchainIqAgent + LangChain / Vercel AI adapters
  index.ts      public exports
scripts/demo.mjs  demo runner (sample / brief / event-risk / digest)
test/             node:test suites (mocked) + one live free-sample check
```

## Notes for the judges

- **Clean-clone test:** `git clone` → `npm install` → `npm run build` →
  `npm test` → `npm run demo` (free sample, no wallet). Paid demos need
  only `SOLANA_PRIVATE_KEY` as above.
- **Paid-call verification status:** the paid path (402 → sign → settle →
  `PAYMENT-RESPONSE`) is exercised in tests against a stubbed 402 flow
  and built from the official x402 v2 Solana client (`@x402/fetch` +
  `@x402/svm`, per the Solana developer docs). No paid call was made
  from this machine during development — the free sample endpoint was
  used for live verification instead. Fund the wallet, run
  `npm run demo:digest`, and the two settlement signatures are printed
  in the output.
- The stance rules in the digest are deterministic and documented in
  `src/format.ts` (`buildDigest`).

## Data: Blockchain IQ x402 endpoints

Buy crypto market data per call with USDC on Solana — no account, no API key. The [full catalogue](https://www.blockchainiq.co/api/x402/v1?partner=sadiocrypto) covers market briefs, event-risk calendars, stablecoin snapshots and research packs, from $0.01 per call. New: the BIQ Signed Oracle serves a signed cbBTC/WETH price for $0.03 per call, verifiable on-chain on Base, and its public keys and daily signed log are free. Setup for agents: [Blockchain IQ agents page](https://www.blockchainiq.co/agents).

Referral link: [Blockchain IQ pricing — 25% off Founder's Club](https://www.blockchainiq.co/pricing?ref=sadiocrypto)

## License

MIT — see [LICENSE](LICENSE).

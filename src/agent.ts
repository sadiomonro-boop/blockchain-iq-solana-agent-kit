/**
 * Build a SolanaAgentKit instance with the Blockchain IQ plugin.
 *
 * The agent's wallet is the same wallet that pays for the x402 calls:
 * a base58 Solana secret key from `privateKey` or SOLANA_PRIVATE_KEY.
 * When no key is given, the agent is built with an ephemeral random
 * keypair instead — the free `get_sample` action still works, and any
 * paid action fails with a clear "set SOLANA_PRIVATE_KEY" error rather
 * than silently paying from a key nobody controls. Never use the
 * ephemeral mode for paid calls.
 */

import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import {
  KeypairWallet,
  SolanaAgentKit,
  createLangchainTools,
  createVercelAITools,
} from "solana-agent-kit";
import { BlockchainIqClient } from "./client.js";
import type { BlockchainIqClientOptions } from "./client.js";
import { blockchainIqPlugin } from "./plugin.js";
import { DEFAULT_SOLANA_RPC_URL } from "./constants.js";

export interface CreateBlockchainIqAgentOptions
  extends BlockchainIqClientOptions {
  /** Solana RPC URL. Defaults to SOLANA_RPC_URL or the public mainnet RPC. */
  rpcUrl?: string;
  /**
   * Use an already-built client instead of building one. Tests pass a
   * client wired to a stub fetch here.
   */
  client?: BlockchainIqClient;
}

export interface BlockchainIqAgent {
  agent: SolanaAgentKit;
  client: BlockchainIqClient;
  /** Public key that pays for calls (base58). */
  payerAddress: string;
  /** True when the wallet is an ephemeral random keypair (no key given). */
  ephemeralWallet: boolean;
  /** Names of the registered Blockchain IQ actions. */
  actionNames: string[];
}

export function createBlockchainIqAgent(
  options: CreateBlockchainIqAgentOptions = {},
): BlockchainIqAgent {
  const rpcUrl =
    options.rpcUrl ?? process.env.SOLANA_RPC_URL ?? DEFAULT_SOLANA_RPC_URL;
  const secret = options.privateKey ?? process.env.SOLANA_PRIVATE_KEY;

  let keypair: Keypair;
  let ephemeralWallet = false;
  if (secret) {
    let bytes: Uint8Array;
    try {
      bytes = bs58.decode(secret);
    } catch {
      throw new Error("SOLANA_PRIVATE_KEY is not valid base58.");
    }
    if (bytes.length !== 64) {
      throw new Error(
        `SOLANA_PRIVATE_KEY must decode to 64 bytes, got ${bytes.length}.`,
      );
    }
    keypair = Keypair.fromSecretKey(bytes);
  } else {
    keypair = Keypair.generate();
    ephemeralWallet = true;
  }

  const wallet = new KeypairWallet(keypair, rpcUrl);
  const client =
    options.client ??
    new BlockchainIqClient({
      ...options,
      // In ephemeral mode there is no paying key: pass the key through
      // only when one was actually given, so paid actions fail loudly.
      privateKey: secret,
    });
  const agent = new SolanaAgentKit(wallet, rpcUrl, {});
  agent.use(blockchainIqPlugin({ client }));

  return {
    agent,
    client,
    payerAddress: keypair.publicKey.toBase58(),
    ephemeralWallet,
    actionNames: agent.actions.map((a) => a.name),
  };
}

/**
 * Expose the agent's Blockchain IQ actions as LangChain tools.
 * Requires @langchain/core (a dependency of solana-agent-kit).
 */
export function getLangchainTools(agent: SolanaAgentKit) {
  return createLangchainTools(agent, agent.actions);
}

/**
 * Expose the agent's Blockchain IQ actions as Vercel AI SDK tools.
 * Requires the `ai` package (installed as a dependency of this repo).
 */
export function getVercelAITools(agent: SolanaAgentKit) {
  return createVercelAITools(agent, agent.actions);
}

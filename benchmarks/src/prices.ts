/**
 * Prices for the cost table. Every figure in it is an estimate: prices change, and the hosted token
 * counts are assumed. Update `checked` when you update a price.
 */
export const PRICES = {
  /** Vercel bills paid build time per CPU minute: wall minutes times the machine's vCPUs. */
  vercelCpuMinute: {
    dollars: 0.0035,
    source: 'https://vercel.com/docs/builds/managing-builds',
    checked: '2026-12-28',
  },
  /** Dollars per million tokens, for prompts under 100K tokens. */
  hosted: [
    { name: 'Claude Haiku 5.5', input: 0.1, output: 0.5 },
    { name: 'Claude Sonnet 5.6', input: 2, output: 10 },
  ],
  hostedSource: 'https://platform.claude.com/docs/en/about-claude/pricing',
  hostedChecked: '2026-12-10',
} as const;

/**
 * Tokens per message and language for a hosted model. Input: the 260-token instructions shared by a
 * batch of 20, plus about 30 tokens of text and context, from one request of the Next.js example
 * measured on 2026-12-27, before the prompt described the answer shape.
 * Output: assumed, for the translation and its JSON key.
 */
export const HOSTED_TOKENS = { input: 260 / 20 + 30, output: 25 } as const;

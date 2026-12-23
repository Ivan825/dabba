/** When the prices below were taken, and from where; eval results record it with every cost. */
export const PRICES_AS_OF = { date: "2026-11-03", source: "Anthropic's published API prices (claude.com/pricing)" };

/** USD per million tokens. Source: Anthropic's published API prices for these models. */
const PRICES: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number };

export const emptyUsage = (): Usage => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });

export function addUsage(a: Usage, u: { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }) {
  a.input += u.input_tokens ?? 0;
  a.output += u.output_tokens ?? 0;
  a.cacheRead += u.cache_read_input_tokens ?? 0;
  a.cacheWrite += u.cache_creation_input_tokens ?? 0;
}

/** Cost in US dollars. Unknown models are priced as Opus so spend is never under-counted. */
export function costUsd(model: string, u: Usage): number {
  const p = PRICES[model] ?? PRICES["claude-opus-5-5"];
  return (u.input * p.input + u.output * p.output + u.cacheRead * p.cacheRead + u.cacheWrite * p.cacheWrite) / 1_000_000;
}

/** For the README: rupees at a fixed, stated rate. */
export const USD_INR = 85;

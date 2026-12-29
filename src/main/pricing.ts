// Public API list prices (USD per 1M tokens), used only to show what the logged token usage WOULD cost
// if it had gone through the pay-as-you-go API. Subscriptions are billed differently; this is a comparison.
// Sources (checked 2026-12-22): Anthropic model table in the Claude API docs (cache writes 1.25× input for
// 5-minute, 2× for 1-hour; cache reads as listed) and https://developers.openai.com/api/docs/pricing
// (standard tier, ≤272K context).
export type Price = { in: number; out: number; read: number; w5?: number; w1h?: number };
export const PRICES_CHECKED = '22/12/2026';
const P: Record<string, Price> = {
  'claude-fable-5-2': { in: 8, out: 40, read: 0.2 },
  'claude-fable-5-1': { in: 10, out: 50, read: 0.25 },
  'claude-opus-5-6': { in: 4, out: 20, read: 0.2 },
  'claude-opus-5-5': { in: 4, out: 20, read: 0.2 },
  'claude-opus-5': { in: 5, out: 25, read: 0.5 },
  'claude-opus-4-8': { in: 5, out: 25, read: 0.5 },
  'claude-sonnet-5-6': { in: 2, out: 10, read: 0.1 },
  'claude-sonnet-5-5': { in: 2, out: 10, read: 0.1 },
  'claude-sonnet-5': { in: 2, out: 10, read: 0.2 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5, read: 0.01 },
  'gpt-5.5': { in: 5, out: 30, read: 0.5 },
  'gpt-5.6-sol': { in: 5, out: 30, read: 0.5 },
  'gpt-5.6-terra': { in: 2, out: 12, read: 0.2 },
  'gpt-5.6-luna': { in: 0.2, out: 1.2, read: 0.02 },
  'gpt-6-astra': { in: 10, out: 50, read: 1 },
  'gpt-6-sol': { in: 2, out: 10, read: 0.2 },
  'gpt-6-luna': { in: 0.1, out: 0.5, read: 0.01 },
  'gpt-6.1-sol': { in: 2, out: 10, read: 0.1 },
  'gpt-6.1-terra': { in: 1, out: 5, read: 0.05 },
  'gpt-6.2-sol': { in: 2, out: 10, read: 0.1 },
  'gpt-6.2-astra': { in: 8, out: 40, read: 0.4 },
  'gpt-6.3-astra': { in: 8, out: 40, read: 0.4 },
};
export function priceOf(model: string): Price | null {
  const m = (model || '').toLowerCase().replace(/\[.*\]$/, '').replace(/-\d{8}$/, '');
  return P[m] || null;
}
/** USD for one row of token counts; null when the model has no known price. */
export function costOf(model: string, r: { input: number; output: number; cache_read: number; cache_write: number; cache_write_1h?: number }): number | null {
  const p = priceOf(model); if (!p) return null;
  const w1 = r.cache_write_1h || 0; const w5 = Math.max(0, (r.cache_write || 0) - w1);
  return ((r.input || 0) * p.in + (r.output || 0) * p.out + (r.cache_read || 0) * p.read + w5 * (p.w5 ?? p.in * 1.25) + w1 * (p.w1h ?? p.in * 2)) / 1e6;
}

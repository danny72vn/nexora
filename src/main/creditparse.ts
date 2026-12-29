// Reading a credit balance out of an unknown platform's JSON (platforms the user adds themselves).
// Uses the field paths the user gave, otherwise looks for the usual names. Returns null rather than guessing a number.
import type { CreditReading } from './connectors';

export type FieldPaths = { leftPath?: string; totalPath?: string; planPath?: string; unit?: string };

export const getPath = (o: any, p: string) => p.split('.').filter(Boolean).reduce((v, k) => (v == null ? v : v[/^\d+$/.test(k) ? Number(k) : k]), o);

function walk(o: any, pre = '', out: [string, any][] = [], depth = 0): [string, any][] {
  if (o && typeof o === 'object' && depth < 5) for (const [k, v] of Object.entries(o)) { const p = pre ? `${pre}.${k}` : k; if (v && typeof v === 'object') walk(v, p, out, depth + 1); else out.push([p, v]); }
  return out;
}
const num = (v: any) => (typeof v === 'number' ? v : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : null);

export function findField(o: any, want: RegExp, avoid?: RegExp, kind: 'num' | 'str' = 'num'): string | undefined {
  const leaves = walk(o).filter(([p, v]) => want.test(p.split('.').pop()!) && !(avoid && avoid.test(p.split('.').pop()!)) && (kind === 'num' ? num(v) != null : typeof v === 'string' && v));
  leaves.sort((a, b) => Number(/credit|point|token/i.test(b[0])) - Number(/credit|point|token/i.test(a[0])) || a[0].length - b[0].length);
  return leaves[0]?.[0];
}

export function makeParser(f: FieldPaths) {
  return (j: any): CreditReading => {
    const lp = f.leftPath || findField(j, /(remain|left|available|balance|credits?$|points?$)/i, /(used|total|limit|expire|time|date|id)$/i);
    const tp = f.totalPath || findField(j, /(total|limit|quota|max)/i, /(used|remain|left|time|date)/i);
    const pp = f.planPath || findField(j, /(plan|membership|tier|subscription|level)/i, /(id|time|date|expire)/i, 'str');
    return { left: lp ? num(getPath(j, lp)) : null, total: tp ? num(getPath(j, tp)) : null, unit: f.unit || 'credit', plan: pp ? String(getPath(j, pp)) : null, extra: { fields: { left: lp, total: tp, plan: pp } } };
  };
}

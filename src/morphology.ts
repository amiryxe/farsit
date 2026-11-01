import { ZWNJ } from './alphabet';
import { addConstraint, exact, type Constraints } from './constraints';

/**
 * Morphology layer. Persian writes many affixes and compound parts as separate pieces
 * joined by ZWNJ (نیم‌فاصله): می‌روم، کتاب‌ها، بزرگ‌ترین، برنامه‌نویسی.
 * Pieces with a stable pronunciation become hard constraints, so the statistical model
 * only has to guess the stem. The affix table is learned offline from the training
 * split (tools/train.ts): keys are "P:<prefix>" / "S:<suffix>", values are labels joined by "|".
 */
export type AffixTable = Readonly<Record<string, string>>;

export interface Segment { text: string; start: number; kind: 'prefix' | 'stem' | 'suffix' }

/** Split on ZWNJ, tag known affixes, and constrain their letters. Returns the segments for `explain`. */
export function morphologyConstraints(letters: string, cs: Constraints, table: AffixTable): Segment[] {
  const parts = letters.split(ZWNJ);
  const segs: Segment[] = [];
  let pos = 0;
  parts.forEach((text, k) => {
    let kind: Segment['kind'] = 'stem';
    let labels: string | undefined;
    if (parts.length > 1 && k === 0 && (labels = table['P:' + text]) !== undefined) kind = 'prefix';
    else if (k > 0 && (labels = table['S:' + text]) !== undefined) kind = 'suffix';
    if (labels !== undefined) {
      labels.split('|').forEach((l, j) => addConstraint(cs, pos + j, { source: 'morphology', note: `${kind} ${text}`, test: exact(l) }));
    }
    segs.push({ text, start: pos, kind });
    pos += text.length + 1;
  });
  return segs;
}

/** Learn the affix table from aligned words: frequent ZWNJ pieces with one dominant reading. */
export function learnAffixes(
  entries: readonly { word: string; labels: readonly string[] }[],
  minCount = 20, minShare = 0.85,
): Record<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const e of entries) {
    const parts = e.word.split(ZWNJ);
    if (parts.length < 2) continue;
    let pos = 0;
    parts.forEach((p, k) => {
      const key = (k === 0 ? 'P:' : 'S:') + p;
      const lab = e.labels.slice(pos, pos + p.length).join('|');
      const m = counts.get(key) ?? counts.set(key, new Map()).get(key)!;
      m.set(lab, (m.get(lab) ?? 0) + 1);
      pos += p.length + 1;
    });
  }
  const out: Record<string, string> = {};
  for (const [key, m] of [...counts].sort(([a], [b]) => (a < b ? -1 : 1))) {
    let tot = 0, best = '', bestN = 0;
    for (const [l, n] of m) { tot += n; if (n > bestN) { bestN = n; best = l; } }
    // prefixes must be real prefixes (short); suffix pieces can be compound heads
    if (key.startsWith('P:') && key.length > 5) continue;
    if (tot >= minCount && bestN / tot >= minShare) out[key] = best;
  }
  return out;
}

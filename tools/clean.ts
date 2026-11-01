/**
 * Training-time cleaning of HomoRich word/pronunciation pairs (never shipped).
 * Every rule is structural (letters + aligned labels); no word lists.
 */
const CONSONANT_FINAL = /[^هیاوآعءئ\u200c]$/;
const OFF = (process.env.CLEAN_OFF ?? '').split(',');
export const RULES = { ezafe: !OFF.includes('ezafe'), ye: !OFF.includes('ye'), shh: !OFF.includes('shh'), garbage: !OFF.includes('garbage') };
export type CleanStats = Record<keyof typeof RULES, number>;

export function cleanLabels(word: string, labels: string[], stats?: CleanStats, rules = RULES): string[] | null {
  const L = labels.slice();
  const n = word.length;
  const bump = (k: keyof CleanStats) => { if (stats) stats[k]++; };
  // garbage: phrase-level pairs where most letters carry nothing (مافکرمیکنیم → mA)
  if (rules.garbage && n >= 5 && L.filter((l) => l === '').length > n / 2) { bump('garbage'); return null; }
  // ش + ه: the corpus writes the cluster as one S (مشهد maSad, روش‌های raveSAye) — restore the h
  if (rules.shh) for (let i = 1; i < n; i++) {
    if (word[i] !== 'ه' || L[i].startsWith('h')) continue;
    const prev = word[i - 1] === '\u200c' ? i - 2 : i - 1;
    if (prev < 0 || word[prev] !== 'ش' || !L[prev].endsWith('S')) continue;
    if (i === n - 1 || word[i + 1] === '\u200c') continue; // silent / final ه
    L[i] = 'h' + L[i]; bump('shh');
  }
  // ezafe on citation forms: …C + e (بدون bedune, نرخ nerxe) → drop the e
  if (rules.ezafe && CONSONANT_FINAL.test(word) && /[^aeoiuA]e$/.test(L[n - 1])) { L[n - 1] = L[n - 1].slice(0, -1); bump('ezafe'); }
  // …ی + ye (کتاب‌های ketAbhAye, نیروی niruye) → y
  if (rules.ye && word.endsWith('ی') && L[n - 1] === 'ye') { L[n - 1] = 'y'; bump('ye'); }
  return L;
}

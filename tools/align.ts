import { REALIZATIONS, SHORT_VOWELS } from '../src/alphabet';

/**
 * Align a written word with its phoneme string: one label per letter, where
 * label = realization (+ doubled consonant for gemination) + optional short vowel.
 * Dynamic programming over (letter index, phoneme index), minimising a small cost.
 * Returns null when the pair cannot be explained (noisy data is discarded).
 */
export function align(letters: string, phon: string): string[] | null {
  const n = letters.length, m = phon.length;
  const INF = 1e9;
  const cost: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(INF));
  const back: (string | null)[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
  cost[0][0] = 0;
  for (let i = 0; i < n; i++) {
    const reals = REALIZATIONS[letters[i]];
    if (!reals) return null;
    for (let j = 0; j <= m; j++) {
      const c0 = cost[i][j];
      if (c0 >= INF) continue;
      reals.forEach((r, ri) => {
        const gems = r.length === 1 && !'aeoAiu?'.includes(r) ? [r, r + r] : [r];
        gems.forEach((g, gi) => {
          for (const v of SHORT_VOWELS) {
            const lab = g + v;
            if (phon.startsWith(lab, j)) {
              const c = c0 + ri * 1.0 + gi * 0.6 + (v ? 0.1 : 0) + (r === '' ? 0.5 : 0);
              const k = j + lab.length;
              if (c < cost[i + 1][k]) { cost[i + 1][k] = c; back[i + 1][k] = lab; }
            }
          }
        });
      });
    }
  }
  if (cost[n][m] >= INF) return null;
  const labels: string[] = new Array(n);
  for (let i = n, j = m; i > 0; i--) {
    const lab = back[i][j]!;
    labels[i - 1] = lab;
    j -= lab.length;
  }
  return labels;
}

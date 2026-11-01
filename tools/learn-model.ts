import { encBow, encLogp, encSym, Model, PAD_LEFT, PAD_RIGHT, type ModelData } from '../src/model';
import type { Entry } from './data';

export interface LearnOptions {
  order: number;
  /** Minimum count for an n-gram of order ≥ 2 to be kept. */
  minCount: number | number[];
  levels: [number, number][];
  /** Minimum occurrences of a letter window to be kept. */
  minContext: number;
  /** Keep a window only if it moves some label probability by at least this much vs. its parent. */
  minShift: number;
  lambda: number;
  /** Drop back-off weights (smaller model, "stupid back-off"). */
  noBackoff?: boolean;
}

export const DEFAULT_OPTIONS: LearnOptions = {
  order: 4,
  minCount: [1, 1, 3, 6],
  levels: [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2], [2, 3], [3, 3]],
  minContext: 4,
  minShift: 0.35,
  lambda: 0.5,
};

/** Learn both statistical components from aligned entries and serialise them. */
export function learnModel(entries: Entry[], opt: LearnOptions = DEFAULT_OPTIONS): ModelData {
  // ---- symbol tables ----
  const labelIdx = new Map<string, number>(), labels: string[] = [];
  const gIdx = new Map<string, number>(); let graphones = '';
  const label = (l: string) => { let i = labelIdx.get(l); if (i === undefined) { labelIdx.set(l, (i = labels.length)); labels.push(l); } return i; };
  const graphone = (ch: string, l: string) => {
    const key = ch + '\0' + l; let g = gIdx.get(key);
    if (g === undefined) { g = gIdx.size + 1; gIdx.set(key, g); graphones += ch + encSym(label(l)); }
    return encSym(g);
  };
  const B = encSym(0);

  // ---- graphone n-gram counts ----
  const N = opt.order;
  const counts: Map<string, number>[] = Array.from({ length: N }, () => new Map());
  for (const e of entries) {
    const seq = B + [...e.word].map((ch, i) => graphone(ch, e.labels[i])).join('') + B;
    for (let i = 1; i < seq.length; i++) {
      for (let k = 1; k <= N && i - k + 1 >= 0; k++) {
        const gram = seq.slice(i - k + 1, i + 1);
        counts[k - 1].set(gram, (counts[k - 1].get(gram) ?? 0) + 1);
      }
    }
  }
  // history statistics for Witten–Bell
  const histTot = new Map<string, number>(), histTypes = new Map<string, number>();
  for (let k = 2; k <= N; k++) for (const [gram, c] of counts[k - 1]) {
    const h = gram.slice(0, -1);
    histTot.set(h, (histTot.get(h) ?? 0) + c);
    histTypes.set(h, (histTypes.get(h) ?? 0) + 1);
  }
  const V = gIdx.size + 1;
  let uniTot = 0; for (const c of counts[0].values()) uniTot += c;
  const pInt = new Map<string, number>(); // interpolated probability of kept grams
  const prob = (gram: string): number => {
    const cached = pInt.get(gram); if (cached !== undefined) return cached;
    if (gram.length === 1) return ((counts[0].get(gram) ?? 0) + 0.5) / (uniTot + 0.5 * V);
    const h = gram.slice(0, -1), lower = prob(gram.slice(1));
    const t = histTot.get(h); if (!t) return lower;
    const lam = t / (t + histTypes.get(h)!);
    return lam * (counts[gram.length - 1].get(gram) ?? 0) / t + (1 - lam) * lower;
  };
  // kept grams and their interpolated probabilities
  const kept: string[][] = [];
  for (let k = 1; k <= N; k++) {
    const rows: string[] = [];
    for (const [gram, c] of counts[k - 1]) {
      if (k > 1 && c < (Array.isArray(opt.minCount) ? opt.minCount[k - 1] : opt.minCount)) continue;
      pInt.set(gram, prob(gram));
      rows.push(gram);
    }
    kept.push(rows.sort());
  }
  // back-off weight of every history that has kept continuations
  const bowOf = (h: string, grams: string[]): number => {
    let num = 1, den = 1;
    for (const g of grams) { num -= pInt.get(g)!; den -= prob(g.slice(1)); }
    return Math.log(Math.max(num, 1e-6) / Math.max(den, 1e-6));
  };
  // serialise grouped by history: keys = (hist, bow, n, n × graphone), probs = n × logp
  const ngrams: string[] = [], probs: string[] = [];
  for (let k = 1; k <= N; k++) {
    let keys = '', ps = '';
    const rows = kept[k - 1];
    for (let i = 0; i < rows.length; ) {
      const h = rows[i].slice(0, k - 1);
      let j = i;
      while (j < rows.length && rows[j].startsWith(h) && rows[j].length === k) j++;
      const group = rows.slice(i, j);
      keys += h + (k > 1 ? encBow(opt.noBackoff ? 0 : bowOf(h, group)) : '') + (k > 1 ? encSym(group.length) : '');
      for (const g of group) { keys += g[k - 1]; ps += encLogp(Math.log(pInt.get(g)!)); }
      i = j;
    }
    ngrams.push(keys); probs.push(ps);
  }

  // ---- letter-window context model ----
  const { levels } = opt;
  const maxL = Math.max(...levels.map((l) => l[0])), maxR = Math.max(...levels.map((l) => l[1]));
  const ctxCounts = levels.map(() => new Map<string, Map<number, number>>());
  for (const e of entries) {
    const s = PAD_LEFT.repeat(maxL) + e.word + PAD_RIGHT.repeat(maxR);
    e.labels.forEach((l, i) => {
      const li = label(l), c = i + maxL;
      levels.forEach(([a, b], k) => {
        const key = s.slice(c - a, c + b + 1);
        let m = ctxCounts[k].get(key); if (!m) ctxCounts[k].set(key, (m = new Map()));
        m.set(li, (m.get(li) ?? 0) + 1);
      });
    });
  }
  const interp = levels.map(() => new Map<string, Map<number, number>>()); // full interpolated dists
  const stored = levels.map(() => new Map<string, Map<number, number>>());
  const contexts: string[] = [], contextProbs: string[] = [];
  levels.forEach(([a], k) => {
    const rows: [string, string][] = [];
    for (const [key, m] of ctxCounts[k]) {
      let t = 0; for (const v of m.values()) t += v;
      const parentKey = k ? key.slice(a - levels[k - 1][0], a + levels[k - 1][1] + 1) : '';
      const parent = k ? interp[k - 1].get(parentKey)! : undefined;
      const lam = t / (t + m.size);
      const dist = new Map<number, number>();
      const support = new Set([...m.keys(), ...(parent?.keys() ?? [])]);
      for (const li of support) dist.set(li, (k ? lam : 1) * (m.get(li) ?? 0) / t + (k ? (1 - lam) * (parent!.get(li) ?? 0) : 0));
      interp[k].set(key, dist);
      if (k && t < opt.minContext) continue;
      // effective distribution the decoder would use without this entry
      let eff: Map<number, number> | undefined;
      for (let j = k - 1; j >= 0 && !eff; j--) eff = stored[j].get(key.slice(a - levels[j][0], a + levels[j][1] + 1));
      let shift = 0;
      for (const li of support) shift = Math.max(shift, Math.abs((dist.get(li) ?? 0) - (eff?.get(li) ?? 0)));
      if (k && shift < opt.minShift) continue;
      const kept = [...dist].filter(([, p]) => p >= 0.01);
      stored[k].set(key, new Map(kept));
      rows.push([key + encSym(kept.length) + kept.map(([li]) => encSym(li)).join(''), kept.map(([, p]) => encLogp(Math.log(p))).join('')]);
    }
    rows.sort((x, y) => (x[0] < y[0] ? -1 : 1));
    contexts.push(rows.map((r) => r[0]).join(''));
    contextProbs.push(rows.map((r) => r[1]).join(''));
  });

  return { order: N, labels, graphones, ngrams, probs, levels, contexts, contextProbs, lambda: opt.lambda };
}

export const buildModel = (entries: Entry[], opt?: LearnOptions) => new Model(learnModel(entries, opt));

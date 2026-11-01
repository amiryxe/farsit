import { SYM_BASE, Q, setQ, encBow, encLogp, encSym, Model, PAD_LEFT, PAD_RIGHT, type ModelData } from '../src/model';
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
  /** n-gram smoothing: Witten–Bell or interpolated modified Kneser–Ney (default). */
  smoothing?: 'wb' | 'kn';
  /**
   * Weighted-difference pruning (Seymore & Rosenfeld): drop an n-gram when
   * count × |ln p(g|h) − ln(bow(h)·p(g|h'))| is below this — i.e. when backing off loses little.
   */
  prune?: number;
  /** Token weighting: each word counts 1 + freqWeight·ln(1+corpus count) times (0 = types only). */
  freqWeight?: number;
  /** Quantisation step (chars per nat). */
  q?: number;
}

export const DEFAULT_OPTIONS: LearnOptions = {
  order: 4,
  minCount: 1,
  levels: [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2], [2, 3], [3, 3]],
  minContext: 5,
  minShift: 0.5,
  lambda: 0.5,
  smoothing: 'wb',
  prune: 4,
  q: 3,
  freqWeight: 0.25,
};

/** Learn both statistical components from aligned entries and serialise them. */
export function learnModel(entries: Entry[], opt: LearnOptions = DEFAULT_OPTIONS): ModelData {
  setQ(opt.q ?? 4);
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
  // assign graphone (and label) ids by frequency so common ones get small ids → 1-byte UTF-8 chars
  const freq = new Map<string, number>(), lfreq = new Map<string, number>();
  for (const e of entries) [...e.word].forEach((ch, i) => {
    const k = ch + '\0' + e.labels[i];
    freq.set(k, (freq.get(k) ?? 0) + e.count + 1);
    lfreq.set(e.labels[i], (lfreq.get(e.labels[i]) ?? 0) + 1);
  });
  for (const [l] of [...lfreq].sort((a, b) => b[1] - a[1])) label(l);
  for (const [k] of [...freq].sort((a, b) => b[1] - a[1])) { const [ch, l] = k.split('\0'); graphone(ch, l); }

  // ---- graphone n-gram counts ----
  const N = opt.order;
  const counts: Map<string, number>[] = Array.from({ length: N }, () => new Map());
  for (const e of entries) {
    const wt = 1 + (opt.freqWeight ?? 0) * Math.log(1 + e.count);
    const seq = B + [...e.word].map((ch, i) => graphone(ch, e.labels[i])).join('') + B;
    for (let i = 1; i < seq.length; i++) {
      for (let k = 1; k <= N && i - k + 1 >= 0; k++) {
        const gram = seq.slice(i - k + 1, i + 1);
        counts[k - 1].set(gram, (counts[k - 1].get(gram) ?? 0) + wt);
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
  const wb = (gram: string): number => {
    const cached = pInt.get(gram); if (cached !== undefined) return cached;
    if (gram.length === 1) return ((counts[0].get(gram) ?? 0) + 0.5) / (uniTot + 0.5 * V);
    const h = gram.slice(0, -1), lower = wb(gram.slice(1));
    const t = histTot.get(h); if (!t) return lower;
    const lam = t / (t + histTypes.get(h)!);
    return lam * (counts[gram.length - 1].get(gram) ?? 0) / t + (1 - lam) * lower;
  };
  const prob = opt.smoothing === 'wb' ? wb : kneserNey(counts, B, V);
  // kept grams and their interpolated probabilities
  const kept: string[][] = [];
  const fullBow = new Map<string, number>();
  if (opt.prune) {
    const num = new Map<string, number>(), den = new Map<string, number>();
    for (let k = 2; k <= N; k++) for (const gram of counts[k - 1].keys()) {
      const h = gram.slice(0, -1);
      num.set(h, (num.get(h) ?? 1) - prob(gram));
      den.set(h, (den.get(h) ?? 1) - prob(gram.slice(1)));
    }
    for (const [h, n] of num) fullBow.set(h, Math.log(Math.max(n, 1e-6) / Math.max(den.get(h)!, 1e-6)));
  }
  for (let k = 1; k <= N; k++) {
    const rows: string[] = [];
    for (const [gram, c] of counts[k - 1]) {
      if (k > 1 && c < (Array.isArray(opt.minCount) ? opt.minCount[k - 1] : opt.minCount)) continue;
      if (k > 1 && opt.prune) {
        const d = Math.log(prob(gram)) - fullBow.get(gram.slice(0, -1))! - Math.log(prob(gram.slice(1)));
        if (c * Math.abs(d) < opt.prune) continue;
      }
      pInt.set(gram, prob(gram));
      rows.push(gram);
    }
    kept.push(rows.sort());
  }
  // back-off weight of a history from its kept continuations (unquantised, so it stays exact)
  const bowOf = (h: string, grams: string[]): number => {
    let num = 1, den = 1;
    for (const g of grams) { num -= pInt.get(g)!; den -= prob(g.slice(1)); }
    return Math.log(Math.max(num, 1e-6) / Math.max(den, 1e-6));
  };
  // ---- trie serialisation: DFS, three streams (structure, probs, back-off weights) ----
  type TNode = { kids: Map<string, TNode>; gram: string };
  const root: TNode = { kids: new Map(), gram: '' };
  const keptSet = new Set<string>();
  for (const rows of kept) for (const g of rows) {
    keptSet.add(g);
    let nd = root;
    for (let i = 0; i < g.length; i++) {
      let ch = nd.kids.get(g[i]);
      if (!ch) nd.kids.set(g[i], (ch = { kids: new Map(), gram: g.slice(0, i + 1) }));
      nd = ch;
    }
  }
  // structure: per node (except full-order leaves) its child count, then each child as the
  // gap to its previous sibling — sorted ids make the gaps small and gzip-friendly.
  // probs: per child one char, 0 = structural node only (no stored probability).
  // bows: one char per history node (depth ≥ 1 with children).
  let tStruct = '', tProbs = '', tBows = '';
  const walk = (nd: TNode) => {
    const kids = [...nd.kids.keys()].sort();
    if (nd.gram.length < N) tStruct += encSym(kids.length);
    if (nd.gram && kids.length) {
      const cont = kids.map((c) => nd.gram + c).filter((g) => keptSet.has(g));
      tBows += encBow(opt.noBackoff || !cont.length ? 0 : bowOf(nd.gram, cont));
    }
    let prev = SYM_BASE - 1;
    for (const c of kids) {
      const ch = nd.kids.get(c)!;
      tStruct += encSym(c.charCodeAt(0) - prev - 1); prev = c.charCodeAt(0);
      tProbs += keptSet.has(ch.gram) ? encLogp(Math.log(pInt.get(ch.gram)!), 1) : encSym(0);
      walk(ch);
    }
  };
  walk(root);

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

  return { order: N, labels, graphones, trie: tStruct, trieProbs: tProbs, trieBows: tBows, levels, contexts, contextProbs, lambda: opt.lambda, q: Q };
}

/**
 * Interpolated modified Kneser–Ney (Chen & Goodman). Lower orders use continuation counts
 * (how many distinct graphones precede a gram), except grams anchored at the word start.
 * Three discounts per order, estimated from count-of-counts.
 */
function kneserNey(counts: Map<string, number>[], B: string, V: number): (gram: string) => number {
  const N = counts.length;
  // effective counts per order
  const eff: Map<string, number>[] = counts.map((m, k) => {
    if (k === N - 1) return m;
    const cont = new Map<string, number>();
    for (const g of counts[k + 1].keys()) { const s = g.slice(1); cont.set(s, (cont.get(s) ?? 0) + 1); }
    const out = new Map<string, number>();
    for (const [g, c] of m) out.set(g, g[0] === B ? c : cont.get(g) ?? c);
    return out;
  });
  const D = eff.map((m) => {
    const n = [0, 0, 0, 0, 0];
    for (const c of m.values()) if (c <= 4) n[c]++;
    const Y = n[1] / (n[1] + 2 * n[2] || 1);
    const d = (i: number) => Math.max(0, Math.min(i, i - (i + 1) * Y * n[i + 1] / (n[i] || 1)));
    return [0, d(1) || 0.5, d(2) || 0.8, d(3) || 1];
  });
  // per history: total, and N1 / N2 / N3+ of continuations
  const hs = eff.map((m, k) => {
    const out = new Map<string, number[]>();
    if (k === 0) return out;
    for (const [g, c] of m) {
      const h = g.slice(0, -1);
      let s = out.get(h); if (!s) out.set(h, (s = [0, 0, 0, 0]));
      s[0] += c; s[Math.min(c, 3)]++;
    }
    return out;
  });
  let uniTot = 0; for (const c of eff[0].values()) uniTot += c;
  const cache = new Map<string, number>();
  const p = (gram: string): number => {
    const hit = cache.get(gram); if (hit !== undefined) return hit;
    const k = gram.length - 1;
    let r: number;
    if (k === 0) {
      r = ((eff[0].get(gram) ?? 0) + 0.5) / (uniTot + 0.5 * V); // add-½ toward uniform
    } else {
      const lower = p(gram.slice(1));
      const s = hs[k].get(gram.slice(0, -1));
      if (!s) r = lower;
      else {
        const c = eff[k].get(gram) ?? 0;
        const gamma = (D[k][1] * s[1] + D[k][2] * s[2] + D[k][3] * s[3]) / s[0];
        r = Math.max(c - D[k][Math.min(c, 3)], 0) / s[0] + gamma * lower;
      }
    }
    cache.set(gram, r);
    return r;
  };
  return p;
}

export const buildModel = (entries: Entry[], opt?: LearnOptions) => new Model(learnModel(entries, opt));

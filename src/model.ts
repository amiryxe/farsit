/**
 * Statistical layer — a compact joint-sequence ("graphone") model decoded with Viterbi.
 *
 * Every letter is emitted together with its label (realization + following short vowel),
 * e.g. ت|te. Two scores are combined for each candidate label:
 *
 *  1. Graphone n-gram  P(gᵢ | gᵢ₋ₙ₊₁ … gᵢ₋₁)   — left-to-right sequence knowledge
 *  2. Context model    P(labelᵢ | letters around i) — sees the letters to the RIGHT too
 *
 * plus hard phonotactic rules (a Persian syllable never starts with two consonants).
 * Callers can restrict the allowed labels per letter (diacritics, wazn, morphology):
 * the decoder then finds the best path that satisfies those constraints.
 *
 * All probabilities are pre-computed offline (tools/) and quantised to one char.
 */

export interface ModelData {
  /** n-gram order. */
  order: number;
  /** Label alphabet (phoneme strings). */
  labels: readonly string[];
  /** Graphone inventory: pairs of (letter char, label char), graphone id = index + 1 (0 = word boundary). */
  graphones: string;
  /**
   * Per order k = 1..N, grouped by history: (k-1 history chars, back-off weight char, count n,
   * n graphone chars) — order 1 is just the graphone chars. History weight lives in the group
   * of its continuations, so no separate back-off table is needed.
   */
  ngrams: readonly string[];
  /** Per order: one logprob char per graphone in `ngrams`, same order (a separate stream gzips better). */
  probs: readonly string[];
  /** Context levels [left, right], nested, shortest first. */
  levels: readonly (readonly [number, number])[];
  /** Per level: window chars, count char n, then n × (label char, logprob char). */
  contexts: readonly string[];
  /** Per level: the logprob chars of `contexts`, in order. */
  contextProbs: readonly string[];
  /** Weight of the context model relative to the n-gram. */
  lambda: number;
}

export const SYM_BASE = 0x30;
/** Log-probabilities are stored as round(-ln p × Q) in one char. */
export const Q = 4;
export const PAD_LEFT = '^';
export const PAD_RIGHT = '$';
const FLOOR = -12; // ln p for anything unseen by the context model

export const encSym = (n: number) => String.fromCharCode(SYM_BASE + n);
export const encBow = (b: number) => String.fromCharCode(SYM_BASE + Math.max(0, Math.min(250, Math.round((b + 4) * Q))));
export const encLogp = (lp: number) => String.fromCharCode(SYM_BASE + Math.min(250, Math.round(-lp * Q)));
const decLogp = (code: number) => -(code - SYM_BASE) / Q;

export type LabelFilter = ((label: string) => boolean) | null | undefined;

export interface DecodeResult {
  labels: string[];
  score: number;
}

interface Hyp { state: number; score: number; back: Back | null; run: number; sv: boolean }
/** Back-pointer chain: avoids copying label arrays on every extension. */
interface Back { label: number; prev: Back | null }
/** Phonotactic summary of a label: leading consonants, whether it has a vowel, trailing consonants. */
interface Shape { lead: number; vowel: boolean; trail: number }

const VOWELS = 'aeoAiu';
/** Graphone ids are packed base-RADIX as (id + 1), so 0 never appears as a digit. */
const RADIX = 512;
const POW = [1, RADIX, RADIX ** 2, RADIX ** 3, RADIX ** 4];
function pack(s: string, from: number, len: number): number {
  let v = 0;
  for (let i = from; i < from + len; i++) v = v * RADIX + (s.charCodeAt(i) - SYM_BASE + 1);
  return v;
}

export class Model {
  /** n-gram tables keyed by packed graphone ids (see `pack`). */
  /** Dense id for every history that has continuations or a back-off weight (packed ids → small int). */
  private readonly histId = new Map<number, number>();
  /** log p keyed by histDenseId × RADIX + graphone digit — small-integer keys stay fast in V8. */
  private readonly prob = new Map<number, number>();
  /** Back-off weight per dense history id. */
  private readonly bowById: number[] = [];
  private readonly ctx: Map<string, Map<number, number>>[] = [];
  /** For each letter: candidate graphone ids with their label index. */
  private readonly byLetter = new Map<string, { g: number; label: number }[]>();
  private readonly maxL: number;
  private readonly maxR: number;
  private readonly shapes: Shape[];

  constructor(readonly data: ModelData) {
    const { graphones, order, levels } = data;
    for (let i = 0; i < graphones.length; i += 2) {
      const letter = graphones[i];
      const label = graphones.charCodeAt(i + 1) - SYM_BASE;
      let list = this.byLetter.get(letter);
      if (!list) this.byLetter.set(letter, (list = []));
      list.push({ g: i / 2 + 1, label });
    }
    const dense = (h: number) => {
      let id = this.histId.get(h);
      if (id === undefined) { id = this.bowById.length; this.histId.set(h, id); this.bowById.push(0); }
      return id;
    };
    dense(0); // empty history
    for (let k = 1; k <= order; k++) {
      const keys = data.ngrams[k - 1], ps = data.probs[k - 1];
      for (let i = 0, p = 0; i < keys.length; ) {
        let id = 0, n = keys.length;
        if (k > 1) {
          id = dense(pack(keys, i, k - 1));
          this.bowById[id] = -decLogp(keys.charCodeAt(i + k - 1)) - 4;
          n = keys.charCodeAt(i + k) - SYM_BASE;
          i += k + 1;
        }
        for (const end = Math.min(keys.length, i + n); i < end; i++, p++) {
          this.prob.set(id * RADIX + keys.charCodeAt(i) - SYM_BASE + 1, decLogp(ps.charCodeAt(p)));
        }
      }
    }
    for (let k = 0; k < levels.length; k++) {
      const [l, r] = levels[k], w = l + r + 1, table = data.contexts[k], ps = data.contextProbs[k];
      let p = 0;
      const m = new Map<string, Map<number, number>>();
      for (let i = 0; i < table.length; ) {
        const key = table.slice(i, i + w);
        const n = table.charCodeAt(i + w) - SYM_BASE;
        const dist = new Map<number, number>();
        for (let j = 0; j < n; j++) dist.set(table.charCodeAt(i + w + 1 + j) - SYM_BASE, decLogp(ps.charCodeAt(p++)));
        m.set(key, dist);
        i += w + 1 + n;
      }
      this.ctx.push(m);
    }
    this.maxL = Math.max(...levels.map((x) => x[0]));
    this.maxR = Math.max(...levels.map((x) => x[1]));
    this.shapes = data.labels.map((lab) => {
      let lead = 0;
      while (lead < lab.length && !VOWELS.includes(lab[lead])) lead++;
      let trail = 0;
      while (trail < lab.length && !VOWELS.includes(lab[lab.length - 1 - trail])) trail++;
      return { lead, vowel: lead < lab.length, trail };
    });
  }

  hasLetter(ch: string): boolean {
    return this.byLetter.has(ch);
  }

  /**
   * Back-off chain of a history (packed ids, most recent last): the dense ids of all its
   * known suffixes, longest first, with the accumulated back-off weight to reach each.
   */
  private chain(hist: number): { ids: number[]; bows: number[] } {
    const ids: number[] = [], bows: number[] = [];
    let bow = 0;
    for (let k = this.data.order - 1; k >= 0; k--) {
      const h = hist % POW[k] ;
      if (k > 0 && h < POW[k - 1]) continue; // history shorter than k
      const id = this.histId.get(h);
      if (id !== undefined) { ids.push(id); bows.push(bow); bow += this.bowById[id]; }
    }
    return { ids, bows };
  }

  /** Back-off n-gram log-probability of graphone digit `g` given a resolved history chain. */
  private lm(c: { ids: number[]; bows: number[] }, g: number): number {
    const { ids, bows } = c;
    for (let j = 0; j < ids.length; j++) {
      const lp = this.prob.get(ids[j] * RADIX + g);
      if (lp !== undefined) return lp + bows[j];
    }
    return FLOOR + (bows.length ? bows[bows.length - 1] + this.bowById[ids[ids.length - 1]] : 0);
  }

  /** Longest-matching context distribution for each position. */
  private contextDists(letters: string): (Map<number, number> | undefined)[] {
    const s = PAD_LEFT.repeat(this.maxL) + letters + PAD_RIGHT.repeat(this.maxR);
    const out: (Map<number, number> | undefined)[] = [];
    const { levels } = this.data;
    for (let i = 0; i < letters.length; i++) {
      const c = i + this.maxL;
      let dist: Map<number, number> | undefined;
      for (let k = levels.length - 1; k >= 0 && !dist; k--) {
        const [l, r] = levels[k];
        dist = this.ctx[k].get(s.slice(c - l, c + r + 1));
      }
      out.push(dist);
    }
    return out;
  }

  /**
   * Viterbi beam search. `filters[i]` may restrict the labels allowed for letter i.
   * Hypotheses with the same n-gram state are merged (true Viterbi recombination).
   */
  decode(letters: string, filters: LabelFilter[] = [], beam = 8): DecodeResult {
    const { order, labels, lambda } = this.data;
    const dists = this.contextDists(letters);
    let hyps: Hyp[] = [{ state: 1 /* boundary */, score: 0, back: null, run: 0, sv: false }];
    const mod = POW[order - 1];
    for (let i = 0; i < letters.length; i++) {
      let cands = this.byLetter.get(letters[i]) ?? [];
      const f = filters[i];
      if (f) {
        const allowed = cands.filter((c) => f(labels[c.label]));
        if (allowed.length) cands = allowed;
      }
      const dist = dists[i];
      const next = new Map<number, Hyp>();
      const chains = hyps.map((h) => this.chain(h.state));
      for (const c of cands) {
        const shape = this.shapes[c.label];
        const g = c.g + 1;
        const ctxScore = lambda * (dist?.get(c.label) ?? FLOOR);
        for (let j = 0; j < hyps.length; j++) {
          const h = hyps[j];
          // phonotactics: no consonant cluster before the first vowel, never 4 consonants in a row
          let run: number, sv: boolean;
          if (shape.vowel) {
            if (h.run + shape.lead >= (h.sv ? 4 : 2)) continue;
            run = shape.trail; sv = true;
          } else {
            run = h.run + shape.lead; sv = h.sv;
            if (run >= (sv ? 4 : 2)) continue;
          }
          const score = h.score + this.lm(chains[j], g) + ctxScore;
          const state = (h.state * RADIX + g) % mod;
          const old = next.get(state);
          if (!old || old.score < score) next.set(state, { state, score, back: { label: c.label, prev: h.back }, run, sv });
        }
      }
      hyps = [...next.values()];
      if (hyps.length > beam) hyps = hyps.sort((a, b) => b.score - a.score).slice(0, beam);
      if (!hyps.length) return { labels: [...letters].map(() => ''), score: -Infinity };
    }
    let best: Hyp | undefined, bestScore = -Infinity;
    for (const h of hyps) {
      const s = h.score + this.lm(this.chain(h.state), 1);
      if (s > bestScore) { bestScore = s; best = h; }
    }
    const out: string[] = new Array(letters.length);
    let k = letters.length;
    for (let p = best!.back; p; p = p.prev) out[--k] = labels[p.label];
    return { labels: out, score: bestScore };
  }
}

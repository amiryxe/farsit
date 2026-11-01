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
   * n-gram trie in depth-first order. Per node (full-order leaves excepted) its child count,
   * then per child the gap to the previous sibling's graphone id. Back-off weights are not
   * stored: they follow from the probabilities and are recomputed at load.
   */
  trie: string;
  /** One logprob char per trie child, same order (0 = structural node with no probability). */
  trieProbs: string;
  /** One back-off weight char per history node (depth ≥ 1 with children), in DFS order. */
  trieBows: string;
  /** Context levels [left, right], nested, shortest first. */
  levels: readonly (readonly [number, number])[];
  /** Per level: window chars, count char n, then n × label char. */
  contexts: readonly string[];
  /** Per level: the logprob chars of `contexts`, in order. */
  contextProbs: readonly string[];
  /** Weight of the context model relative to the n-gram. */
  lambda: number;
  /** Quantisation step used for this model's logprobs. */
  q?: number;
}

export const SYM_BASE = 0x30;
/** Log-probabilities are stored as round(-ln p × Q) in one char. */
export let Q = 4;
/** Training-time only: change the quantisation step. */
export const setQ = (q: number) => { Q = q; };
export const PAD_LEFT = '^';
export const PAD_RIGHT = '$';
const FLOOR = -12;
const BOW_FLOOR = 1e-3; // ln p for anything unseen by the context model

export const encSym = (n: number) => String.fromCharCode(SYM_BASE + n);
export const encBow = (b: number) => String.fromCharCode(SYM_BASE + Math.max(0, Math.min(250, Math.round((b + 4) * Q))));
export const encLogp = (lp: number, off = 0) => String.fromCharCode(SYM_BASE + off + Math.min(250, Math.round(-lp * Q)));

export type LabelFilter = ((label: string) => boolean) | null | undefined;

export interface DecodeResult {
  labels: string[];
  score: number;
}

/** Phonotactic summary of a label: leading consonants, whether it has a vowel, trailing consonants. */
interface Shape { lead: number; vowel: boolean; trail: number }

const VOWELS = 'aeoAiu';
/** Child keys are nodeId × RADIX + graphone digit (id + 1; digit 1 = word boundary). */
const RADIX = 512;

/** Open-addressing int → int hash on typed arrays: no boxing, no Map overhead on the hot path. */
class IntMap {
  private keys: Int32Array;
  private vals: Int32Array;
  private mask: number;
  constructor(n: number) {
    let cap = 16;
    while (cap < n * 2) cap <<= 1;
    this.keys = new Int32Array(cap).fill(-1);
    this.vals = new Int32Array(cap);
    this.mask = cap - 1;
  }
  set(k: number, v: number): void {
    let i = (Math.imul(k, 0x9e3779b1) >>> 0) & this.mask;
    while (this.keys[i] !== -1 && this.keys[i] !== k) i = (i + 1) & this.mask;
    this.keys[i] = k; this.vals[i] = v;
  }
  get(k: number): number {
    let i = (Math.imul(k, 0x9e3779b1) >>> 0) & this.mask;
    for (;;) {
      const x = this.keys[i];
      if (x === k) return this.vals[i];
      if (x === -1) return -1;
      i = (i + 1) & this.mask;
    }
  }
}

export class Model {
  /** (node, digit) → child node. Node 0 is the root (empty history). */
  private readonly child: IntMap;
  /** Per node: log p of its last graphone given its parent (NaN = not stored). */
  private readonly lp: Float32Array;
  /** Per node: back-off weight when used as a history. */
  private readonly bow: Float32Array;
  /** Per node: longest proper suffix that is a history node (-1 for the root). */
  private readonly link: Int32Array;
  /** Per node: 1 if it has children (can serve as a decoder state). */
  private readonly hasKids: Uint8Array;
  /** Context trie: (node, letter index) → child; per node an optional label distribution. */
  private ctxChild: IntMap;
  private readonly ctxNodes: (Map<number, number> | undefined)[];
  private readonly ctxOffsets: number[];
  private readonly charIdx = new Map<number, number>();
  private codeBuf = new Int32Array(64);
  /** For each letter: candidate graphone digits and label indices. */
  private readonly byLetter = new Map<string, { g: Int32Array; label: Int32Array }>();
  private readonly maxL: number;
  private readonly maxR: number;
  private readonly shapes: Shape[];
  private readonly ctxPad: [string, string];
  /** Reusable back-pointer storage. */
  private backLabel = new Int32Array(4096);
  private backPrev = new Int32Array(4096);
  /** Recombination table (see decode). */
  private readonly stamp = new Int32Array(1024);
  private readonly slotKey = new Int32Array(1024);
  private readonly slotIdx = new Int32Array(1024);
  private gen = 0;

  constructor(readonly data: ModelData) {
    const q = data.q ?? 4, dec = (code: number) => -(code - SYM_BASE) / q;
    const { graphones, order: N, levels, trie, trieProbs, trieBows } = data;
    const tmp = new Map<string, { g: number[]; label: number[] }>();
    for (let i = 0; i < graphones.length; i += 2) {
      const letter = graphones[i];
      let e = tmp.get(letter);
      if (!e) tmp.set(letter, (e = { g: [], label: [] }));
      e.g.push(i / 2 + 2); e.label.push(graphones.charCodeAt(i + 1) - SYM_BASE);
    }
    for (const [k, e] of tmp) this.byLetter.set(k, { g: Int32Array.from(e.g), label: Int32Array.from(e.label) });

    // ---- trie: one pass, iterative DFS ----
    const nNodes = trieProbs.length + 1;
    this.child = new IntMap(nNodes);
    const lp = (this.lp = new Float32Array(nNodes));
    const parent = new Int32Array(nNodes), digit = new Int32Array(nNodes), depth = new Uint8Array(nNodes);
    const hasKids = (this.hasKids = new Uint8Array(nNodes));
    this.bow = new Float32Array(nNodes);
    let nb = 0;
    let pos = 0, next = 1;
    const stackNode: number[] = [0], stackLeft: number[] = [trie.charCodeAt(pos++) - SYM_BASE], stackPrev: number[] = [-1];
    hasKids[0] = stackLeft[0] > 0 ? 1 : 0;
    while (stackNode.length) {
      const top = stackNode.length - 1;
      if (stackLeft[top] === 0) { stackNode.pop(); stackLeft.pop(); stackPrev.pop(); continue; }
      stackLeft[top]--;
      const p = stackNode[top];
      const id = stackPrev[top] + 1 + trie.charCodeAt(pos++) - SYM_BASE;
      stackPrev[top] = id;
      const n = next++;
      const pc = trieProbs.charCodeAt(n - 1) - SYM_BASE;
      lp[n] = pc === 0 ? NaN : -(pc - 1) / q;
      parent[n] = p; digit[n] = id + 1; depth[n] = depth[p] + 1;
      this.child.set(p * RADIX + id + 1, n);

      if (depth[n] < N) {
        const k = trie.charCodeAt(pos++) - SYM_BASE;
        if (k) { hasKids[n] = 1; this.bow[n] = (trieBows.charCodeAt(nb++) - SYM_BASE) / q - 4; stackNode.push(n); stackLeft.push(k); stackPrev.push(-1); }
      }
    }
    // suffix links: drop the oldest graphone, then back off to the longest existing history
    const link = (this.link = new Int32Array(nNodes).fill(-1));
    const order: number[] = [];
    for (let d = 1; d < N; d++) for (let n = 1; n < nNodes; n++) if (depth[n] === d && hasKids[n]) order.push(n);
    const path: number[] = [];
    for (const n of order) {
      path.length = 0;
      for (let x = n; x; x = parent[x]) path.push(digit[x]); // newest first
      let best = 0;
      for (let start = path.length - 2; start >= 0; start--) {
        let x = 0;
        for (let j = start; j >= 0 && x >= 0; j--) x = this.child.get(x * RADIX + path[j]);
        if (x > 0 && hasKids[x]) { best = x; break; }
      }
      link[n] = best;
    }
    // Context windows grow one letter per level (right, then left), so the levels form a trie
    // walked outwards from the centre letter: no string slicing at decode time.
    this.ctxChild = new IntMap(64);
    const ctxNodes: (Map<number, number> | undefined)[] = [undefined];
    const kidsTmp = new Map<number, number>();
    const charIdx = (code: number) => {
      let x = this.charIdx.get(code);
      if (x === undefined) this.charIdx.set(code, (x = this.charIdx.size + 1));
      return x;
    };
    for (let k = 0; k < levels.length; k++) {
      const [l, r] = levels[k], w = l + r + 1, table = data.contexts[k], ps = data.contextProbs[k];
      let p = 0;
      for (let i = 0; i < table.length; ) {
        // walk/extend: centre, then alternately right/left in level order
        let node = 0;
        for (let j = 0; j <= k; j++) {
          const [lj, rj] = levels[j];
          const off = j === 0 ? 0 : rj > levels[j - 1][1] ? rj : -lj;
          const key = node * 128 + charIdx(table.charCodeAt(i + l + off));
          let c = kidsTmp.get(key);
          if (c === undefined) { c = ctxNodes.length; ctxNodes.push(undefined); kidsTmp.set(key, c); }
          node = c;
        }
        const n = table.charCodeAt(i + w) - SYM_BASE;
        const dist = new Map<number, number>();
        for (let j = 0; j < n; j++) dist.set(table.charCodeAt(i + w + 1 + j) - SYM_BASE, dec(ps.charCodeAt(p++)));
        ctxNodes[node] = dist;
        i += w + 1 + n;
      }
    }
    this.ctxChild = new IntMap(kidsTmp.size);
    for (const [key, c] of kidsTmp) this.ctxChild.set(key, c);
    this.ctxNodes = ctxNodes;
    this.ctxOffsets = levels.map(([l, r], j) => (j === 0 ? 0 : r > levels[j - 1][1] ? r : -l));
    this.maxL = Math.max(...levels.map((x) => x[0]));
    this.maxR = Math.max(...levels.map((x) => x[1]));
    this.ctxPad = [PAD_LEFT.repeat(this.maxL), PAD_RIGHT.repeat(this.maxR)];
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

  /** Back-off log-probability of digit `g` after history node `h`. */
  private score(h: number, g: number): number {
    let acc = 0;
    for (let n = h; n >= 0; n = this.link[n]) {
      const c = this.child.get(n * RADIX + g);
      if (c > 0) { const v = this.lp[c]; if (v === v) return acc + v; }
      acc += this.bow[n];
    }
    return acc + FLOOR;
  }

  /** Decoder state set by `step`. */
  private nextState = 0;

  /**
   * One walk down the back-off chain giving both the log-probability of `g` after state `h`
   * and (in `nextState`) the state after it: the longest known history that is a suffix.
   */
  private step(h: number, g: number): number {
    let acc = 0, lp = NaN, st = -1;
    for (let n = h; n >= 0; n = this.link[n]) {
      const c = this.child.get(n * RADIX + g);
      if (c > 0) {
        if (st < 0 && this.hasKids[c]) st = c;
        if (lp !== lp) { const v = this.lp[c]; if (v === v) lp = acc + v; }
        if (st >= 0 && lp === lp) break;
      }
      if (lp !== lp) acc += this.bow[n];
    }
    this.nextState = st < 0 ? 0 : st;
    return lp === lp ? lp : acc + FLOOR;
  }

  /**
   * How "familiar" a decoded path is: the fraction of its graphones (end marker included) found
   * without backing off from the full history. Near 1 only for spellings the model has
   * effectively memorised — used to leave such words to the model.
   */
  familiarity(letters: string, labels: string[]): number {
    let h = this.advance(0, 1), hits = 0;
    const L = this.data.labels;
    const gs: number[] = [];
    for (let i = 0; i < letters.length; i++) {
      const e = this.byLetter.get(letters[i]);
      if (!e) return 0;
      let g = -1;
      for (let c = 0; c < e.g.length; c++) if (L[e.label[c]] === labels[i]) { g = e.g[c]; break; }
      if (g < 0) return 0;
      gs.push(g);
    }
    gs.push(1);
    for (const g of gs) {
      const c = this.child.get(h * RADIX + g);
      if (c > 0 && this.lp[c] === this.lp[c]) hits++;
      h = this.advance(h, g);
    }
    return hits / gs.length;
  }

  /** Decoder state after emitting `g` from state `h`. */
  private advance(h: number, g: number): number {
    for (let n = h; n >= 0; n = this.link[n]) {
      const c = this.child.get(n * RADIX + g);
      if (c > 0 && this.hasKids[c]) return c;
    }
    return 0;
  }

  /** Longest-matching context distribution for each position. */
  private contextDists(letters: string): (Map<number, number> | undefined)[] {
    const n = letters.length, out: (Map<number, number> | undefined)[] = new Array(n);
    const L = this.maxL, codes = this.codeBuf.length >= n + L + this.maxR ? this.codeBuf : (this.codeBuf = new Int32Array((n + L + this.maxR) * 2));
    const padL = this.charIdx.get(PAD_LEFT.charCodeAt(0)) ?? 0, padR = this.charIdx.get(PAD_RIGHT.charCodeAt(0)) ?? 0;
    for (let i = 0; i < L; i++) codes[i] = padL;
    for (let i = 0; i < n; i++) codes[L + i] = this.charIdx.get(letters.charCodeAt(i)) ?? 0;
    for (let i = 0; i < this.maxR; i++) codes[L + n + i] = padR;
    const offs = this.ctxOffsets, nodes = this.ctxNodes, kids = this.ctxChild;
    for (let i = 0; i < n; i++) {
      const c = i + L;
      let node = 0, dist: Map<number, number> | undefined;
      for (let j = 0; j < offs.length; j++) {
        const x = codes[c + offs[j]];
        if (!x) break;
        node = kids.get(node * 128 + x);
        if (node < 0) break;
        if (nodes[node]) dist = nodes[node];
      }
      out[i] = dist;
    }
    return out;
  }

  /**
   * Viterbi beam search. `filters[i]` may restrict the labels allowed for letter i.
   * Hypotheses with the same (n-gram state, phonotactic state) are merged; states are reduced
   * to the longest history the model knows, so the merge is exact.
   */
  decode(letters: string, filters: LabelFilter[] = [], beam = 8): DecodeResult {
    const { labels, lambda } = this.data;
    const dists = this.contextDists(letters);
    const cap = Math.min(Math.max(beam, 1) * 64, 512);
    let hState = new Int32Array(cap), hScore = new Float64Array(cap), hBack = new Int32Array(cap), hPh = new Int32Array(cap);
    let nState = new Int32Array(cap), nScore = new Float64Array(cap), nBack = new Int32Array(cap), nPh = new Int32Array(cap);
    const need = letters.length * cap + 1;
    if (this.backLabel.length < need) { this.backLabel = new Int32Array(need * 2); this.backPrev = new Int32Array(need * 2); }
    const bl = this.backLabel, bp = this.backPrev;
    const { stamp, slotKey, slotIdx } = this;
    let nb = 0, nh = 1;
    hState[0] = this.advance(0, 1); hScore[0] = 0; hBack[0] = -1; hPh[0] = 0; // after the word boundary
    const allowed: number[] = [];
    for (let i = 0; i < letters.length; i++) {
      const e = this.byLetter.get(letters[i]);
      allowed.length = 0;
      if (e) {
        const f = filters[i];
        for (let c = 0; c < e.g.length; c++) if (!f || f(labels[e.label[c]])) allowed.push(c);
        if (!allowed.length) for (let c = 0; c < e.g.length; c++) allowed.push(c);
      }
      const dist = dists[i];
      let nn = 0;
      const gen = ++this.gen;
      for (const c of allowed) {
        const label = e!.label[c], g = e!.g[c];
        const shape = this.shapes[label];
        const ctxScore = lambda * (dist?.get(label) ?? FLOOR);
        for (let j = 0; j < nh; j++) {
          const ph = hPh[j], hrun = ph >> 1, hsv = ph & 1;
          // phonotactics: no consonant cluster before the first vowel, never 4 consonants in a row
          let run: number, sv: number;
          if (shape.vowel) {
            if (hrun + shape.lead >= (hsv ? 4 : 2)) continue;
            run = shape.trail; sv = 1;
          } else {
            run = hrun + shape.lead; sv = hsv;
            if (run >= (sv ? 4 : 2)) continue;
          }
          const st = hState[j];
          const score = hScore[j] + this.step(st, g) + ctxScore;
          const state = this.nextState, nph = (run << 1) | sv;
          // recombination via a generation-stamped open-addressing table
          const key = state * 8 + nph;
          let slot = (Math.imul(key, 0x9e3779b1) >>> 22) & 1023, k = -1;
          while (stamp[slot] === gen) {
            if (slotKey[slot] === key) { k = slotIdx[slot]; break; }
            slot = (slot + 1) & 1023;
          }
          if (k >= 0) { if (nScore[k] >= score) continue; }
          else {
            if (nn === nState.length) continue;
            k = nn++; nState[k] = state; nPh[k] = nph;
            stamp[slot] = gen; slotKey[slot] = key; slotIdx[slot] = k;
          }
          nScore[k] = score;
          bl[nb] = label; bp[nb] = hBack[j]; nBack[k] = nb++;
        }
      }
      if (!nn) return { labels: [...letters].map(() => ''), score: -Infinity };
      if (nn > beam) {
        const idx = Array.from({ length: nn }, (_, x) => x).sort((a, b) => nScore[b] - nScore[a]);
        for (let x = 0; x < beam; x++) {
          const y = idx[x];
          hState[x] = nState[y]; hScore[x] = nScore[y]; hBack[x] = nBack[y]; hPh[x] = nPh[y];
        }
        nh = beam;
      } else {
        [hState, nState] = [nState, hState]; [hScore, nScore] = [nScore, hScore];
        [hBack, nBack] = [nBack, hBack]; [hPh, nPh] = [nPh, hPh];
        nh = nn;
      }
    }
    // a Persian syllable closes on at most two consonants: no word ends in three
    let best = -1, bestScore = -Infinity, anyOk = false;
    for (let j = 0; j < nh; j++) if (hPh[j] >> 1 < 3) anyOk = true;
    for (let j = 0; j < nh; j++) {
      if (anyOk && hPh[j] >> 1 >= 3) continue;
      const s = hScore[j] + this.score(hState[j], 1);
      if (s > bestScore) { bestScore = s; best = j; }
    }
    const out: string[] = new Array(letters.length);
    let k = letters.length;
    for (let p = hBack[best]; p >= 0; p = bp[p]) out[--k] = labels[bl[p]];
    return { labels: out, score: bestScore };
  }
}

/**
 * Shared training pipeline (used by train.ts and tune.ts):
 *   model on train → affixes on train → per-affix and per-wazn decisions on dev.
 * The test split is never passed in here.
 */
import { Core, type CoreData, type Layers } from '../src/core';
import { learnAffixes } from '../src/morphology';
import { render } from '../src/render';
import { marginKey, matchWazn, offKey, WAZNS, waznConstraints } from '../src/wazn';
import { toFilters, type Constraints } from '../src/constraints';
import { constraintsFor } from '../src/core';
import { hash01, stemKey, type Entry } from './data';
import type { ModelData } from '../src/model';
import { DEFAULT_OPTIONS, learnModel, type LearnOptions } from './learn-model';

// most gating first; a looser gate must win strictly more dev words. Infinity = gate off.
const GATES = [-Infinity, -4, -3.6, -3.3, -3.1, -2.9, -2.7, -2.5, Infinity];
/** Relative precision floors tried for pattern + ending pairs, strictest first: a looser floor must win strictly more dev words (as with the gate, fewer overrides win ties). */
const PREC_FLOORS = [0.3, 0.2, 0.1, 0];
/** Cross-fitting folds over dev when the shipped model also learns dev. */
const FOLDS = 5;
const MARGINS = [0, 1, 2, 3, 4, 6, 9, 12, 16, 20, 30, 1e9];
export const ok = (out: string, phon: string) => out === render(phon);

/**
 * final: when given, the shipped n-gram/context model is re-learned on these entries
 * (train + dev). Affixes are still chosen with the train-only model; wazn margins and the
 * gate are tuned on dev rows scored by cross-fitted train + other-folds models, so no dev
 * word is judged by a model that saw it, yet the score scale matches the shipped model.
 */
export function buildData(train: Entry[], dev: Entry[], opt: LearnOptions = DEFAULT_OPTIONS, log = false, final?: Entry[]): CoreData {
  const model = learnModel(train, opt);
  const learned = learnAffixes(train);
  // keep an affix only if forcing it helps on dev (the corpus spells some pieces inconsistently)
  const probeM = new Core({ model, affixes: learned, waznMargins: {} });
  const gain = new Map<string, number>();
  for (const e of dev) {
    if (!e.word.includes('\u200c')) continue;
    const on = ok(probeM.word(e.word, { wazn: false }).output, e.phon);
    const off = ok(probeM.word(e.word, { wazn: false, morphology: false }).output, e.phon);
    if (on === off) continue;
    const parts = e.word.split('\u200c');
    parts.forEach((t, k) => {
      const key = (k === 0 ? 'P:' : 'S:') + t;
      if (key in learned) gain.set(key, (gain.get(key) ?? 0) + (on ? 1 : -1));
    });
  }
  const affixes = Object.fromEntries(Object.entries(learned).filter(([k]) => (gain.get(k) ?? 0) >= 0));
  if (log) console.log(`affixes: ${Object.keys(learned).length} learned, dropped on dev: ${[...gain].filter(([, g]) => g < 0).map(([k, g]) => `${k} (${g})`).join(' ') || 'none'}`);
  // wazn margins: precompute, per dev word, the free decode and every pattern's (gap, score, correct),
  // then coordinate ascent over per-pattern margins (off or one of MARGINS) on dev accuracy.
  // Rows come from the model the margins will be applied to. With final (train + dev), each
  // dev word is scored by a cross-fitted model trained on train + the other dev folds: it has
  // not seen that word, but its scores are on the scale of the shipped model.
  // pattern + ending precision on the training words: how often the gold reading fits the pattern
  const prec = new Map<string, [number, number]>();
  for (const e of train) {
    if (e.word.includes('\u200c')) continue;
    for (const mt of matchWazn(e.word)) {
      if (mt.suffix === 'ا') continue;
      const s = prec.get(offKey(mt)) ?? [0, 0];
      s[0]++; if (mt.labels.every((l, j) => l.split('|').includes(e.labels[mt.start + j]))) s[1]++;
      prec.set(offKey(mt), s);
    }
  }
  // An ending can make a pattern implausible (تفعّل + ه: tafa''ol nouns take no ه). A pair with an
  // ending, seen >= 5 times in train, is off when its precision is below floor x the bare pattern's.
  const offPairs = (floor: number) => new Set([...prec].filter(([k, [n, h]]) => {
    const [pat, suf] = k.split('+');
    const bare = prec.get(pat + '+');
    return suf !== '' && n >= 5 && !!bare && h / n < floor * (bare[1] / bare[0]);
  }).map(([k]) => k));
  type Cand = { name: string; pat: string; off: string; gap: number; score: number; ok: boolean };
  const rows: { free: boolean; cands: Cand[]; conf: number }[] = [];
  const addRows = (mdl: ModelData, set: Entry[]) => {
    const probe = new Core({ model: mdl, affixes, waznMargins: {} });
    const m = probe.model;
    for (const e of set) {
      const segs = probe.word(e.word, { wazn: false });
      const stem = segs.segments.find((x) => x.kind === 'stem');
      if (!stem) continue;
      const matches = matchWazn(stem.text, stem.start);
      if (!matches.length) continue;
      const base = constraintsFor(probe, e.word);
      const cands: Cand[] = [];
      for (const mt of matches) {
        if (mt.suffix === 'ا') continue;
        const c2: Constraints = base.cs.map((x) => (x ? [...x] : x));
        waznConstraints(mt, c2);
        const r = m.decode(base.letters, toFilters(c2), 8);
        cands.push({ name: marginKey(mt), pat: mt.wazn.name, off: offKey(mt), gap: segs.score - r.score, score: r.score, ok: ok(render(r.labels.join('')), e.phon) });
      }
      rows.push({ free: ok(segs.output, e.phon), cands, conf: segs.segments.length === 1 && m.familiarity(base.letters, segs.steps.map((x) => x.label)) === 1 ? segs.score / base.letters.length : -Infinity });
    }
  };
  if (final) {
    const fold = (e: Entry) => Math.floor(hash01(stemKey(e.word) + '#fold') * FOLDS);
    for (let k = 0; k < FOLDS; k++) {
      const held = new Set(dev.filter((e) => fold(e) === k));
      addRows(learnModel([...train, ...dev.filter((e) => !held.has(e))], opt), [...held]);
    }
  } else addRows(model, dev);
  const margins = new Map<string, number>(); // name → margin; absent = off
  let gate = -Infinity; // free decodes more confident than this (per letter) are left alone
  let off = new Set<string>(); // pattern + ending pairs switched off
  const evalAll = () => {
    let hit = 0;
    for (const r of rows) {
      if (r.conf > gate) { hit += +r.free; continue; }
      let best: Cand | undefined;
      for (const c of r.cands) {
        if (off.has(c.off)) continue;
        const mg = margins.get(c.name);
        if (mg !== undefined && margins.has(c.pat) && c.gap <= mg && (!best || c.score > best.score)) best = c;
      }
      hit += +(best ? best.ok : r.free);
    }
    return hit;
  };
  // the confidence gate is tuned jointly with the margins; on a tie the stricter gate wins (fewer overrides)
  // ...and so is the relative precision floor for pattern + ending pairs (offPairs)
  let bestG = { hits: -1, gate: -Infinity, margins: new Map<string, number>(), floor: 0 };
  for (const floor of PREC_FLOORS) for (const g of GATES) {
    off = offPairs(floor);
    gate = g; margins.clear();
    let cur = evalAll();
    for (let pass = 0; pass < 3; pass++) {
      for (const w of WAZNS) {
        let bestM: number | undefined = margins.get(w.name), bestV = cur;
        for (const mg of [undefined, ...MARGINS]) {
          if (mg === undefined) margins.delete(w.name); else margins.set(w.name, mg);
          const v = evalAll();
          if (v > bestV) { bestV = v; bestM = mg; }
        }
        if (bestM === undefined) margins.delete(w.name); else margins.set(w.name, bestM);
        cur = bestV;
      }
    }
    if (log) console.log(`  floor ${floor} gate ${g}: ${cur}`);
    if (cur > bestG.hits) bestG = { hits: cur, gate: g, margins: new Map(margins), floor };
  }
  gate = bestG.gate; margins.clear(); for (const [k, v] of bestG.margins) margins.set(k, v);
  const cur = bestG.hits;
  const waznMargins: Record<string, number> = {};
  for (const [k, v] of margins) waznMargins[k] = v === 1e9 ? 99 : v;
  if (log) console.log(`wazn: ${rows.length} dev words match a pattern · on: ${[...margins].map(([k, v]) => `${k}≤${v === 1e9 ? '∞' : v}`).join(' ')} · gate ${gate} · dev hits ${cur}`);
  const wg = gate === Infinity ? {} : { waznGate: gate === -Infinity ? -1e9 : gate };
  // only pairs of patterns that are switched on matter at run time
  const waznOff = [...offPairs(bestG.floor)].filter((k) => k.split('+')[0] in waznMargins).sort();
  if (log) console.log(`precision floor ${bestG.floor}: off ${waznOff.join(' ') || 'none'}`);
  return { model: final ? learnModel(final, opt) : model, affixes, waznMargins, ...wg, ...(waznOff.length ? { waznOff } : {}) };
}

export function accuracy(core: Core, set: Entry[], layers: Layers = {}, beam?: number) {
  let hit = 0, w = 0, wHit = 0;
  for (const e of set) {
    const h = ok(core.word(e.word, layers, {}, beam).output, e.phon);
    hit += +h; const wt = Math.log(1 + e.count); w += wt; if (h) wHit += wt;
  }
  return { exact: (100 * hit) / set.length, weighted: (100 * wHit) / w };
}

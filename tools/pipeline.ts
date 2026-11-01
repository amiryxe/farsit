/**
 * Shared training pipeline (used by train.ts and tune.ts):
 *   model on train → affixes on train → per-affix and per-wazn decisions on dev.
 * The test split is never passed in here.
 */
import { Core, type CoreData, type Layers } from '../src/core';
import { learnAffixes } from '../src/morphology';
import { render } from '../src/render';
import { marginKey, matchWazn, WAZNS, waznConstraints } from '../src/wazn';
import { toFilters, type Constraints } from '../src/constraints';
import { constraintsFor } from '../src/core';
import type { Entry } from './data';
import { DEFAULT_OPTIONS, learnModel, type LearnOptions } from './learn-model';

const WF = +(process.env.WF ?? 0); // weight of sqrt(corpus count) in the dev objective
// most gating first; a looser gate must win strictly more dev words. Infinity = gate off.
const GATES = [-Infinity, -4, -3.6, -3.3, -3.1, -2.9, -2.7, -2.5, Infinity];
const MARGINS = [0, 1, 2, 3, 4, 6, 9, 12, 16, 20, 30, 1e9];
export const ok = (out: string, phon: string) => out === render(phon);

export function buildData(train: Entry[], dev: Entry[], opt: LearnOptions = DEFAULT_OPTIONS, log = false): CoreData {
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
  const probe = new Core({ model, affixes, waznMargins: {} });
  type Cand = { name: string; pat: string; gap: number; score: number; ok: boolean };
  const rows: { free: boolean; cands: Cand[]; conf: number; wt: number }[] = [];
  const m = probe.model;
  for (const e of dev) {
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
      cands.push({ name: marginKey(mt), pat: mt.wazn.name, gap: segs.score - r.score, score: r.score, ok: ok(render(r.labels.join('')), e.phon) });
    }
    rows.push({ free: ok(segs.output, e.phon), cands, wt: 1 + WF * Math.sqrt(e.count), conf: segs.segments.length === 1 && m.familiarity(base.letters, segs.steps.map((x) => x.label)) === 1 ? segs.score / base.letters.length : -Infinity });
  }
  const margins = new Map<string, number>(); // name → margin; absent = off
  let gate = -Infinity; // free decodes more confident than this (per letter) are left alone
  const evalAll = () => {
    let hit = 0;
    for (const r of rows) {
      if (r.conf > gate) { hit += r.wt * +r.free; continue; }
      let best: Cand | undefined;
      for (const c of r.cands) {
        const mg = margins.get(c.name);
        if (mg !== undefined && margins.has(c.pat) && c.gap <= mg && (!best || c.score > best.score)) best = c;
      }
      hit += r.wt * +(best ? best.ok : r.free);
    }
    return hit;
  };
  // the confidence gate is tuned jointly with the margins; on a tie the stricter gate wins (fewer overrides)
  let bestG = { hits: -1, gate: -Infinity, margins: new Map<string, number>() };
  for (const g of GATES) {
    gate = g; margins.clear();
  let cur = evalAll();
    for (let pass = 0; pass < 3; pass++) {
      for (const w of WAZNS) {
        let bestM: number | undefined = margins.get(w.name), bestV = cur;
        for (const mg of [undefined, ...MARGINS]) {
          if (mg === undefined) margins.delete(w.name); else margins.set(w.name, mg);
          const v = evalAll();
          if (v > bestV + 1e-9) { bestV = v; bestM = mg; }
        }
        if (bestM === undefined) margins.delete(w.name); else margins.set(w.name, bestM);
        cur = bestV;
      }
    }
    if (log) console.log(`  gate ${g}: ${cur}`);
    if (cur > bestG.hits) bestG = { hits: cur, gate: g, margins: new Map(margins) };
  }
  gate = bestG.gate; margins.clear(); for (const [k, v] of bestG.margins) margins.set(k, v);
  const cur = bestG.hits;
  const waznMargins: Record<string, number> = {};
  for (const [k, v] of margins) waznMargins[k] = v === 1e9 ? 99 : v;
  if (log) console.log(`wazn: ${rows.length} dev words match a pattern · on: ${[...margins].map(([k, v]) => `${k}≤${v === 1e9 ? '∞' : v}`).join(' ')} · gate ${gate} · dev hits ${cur}`);
  // implicit tanvin margin: per dev word ending in bare ا, free vs forced "-an" decode
  const wg = gate === Infinity ? {} : { waznGate: gate === -Infinity ? -1e9 : gate };
  const tp = new Core({ model, affixes, waznMargins, ...wg, tanvinMargin: 1e9 });
  const tf = new Core({ model, affixes, waznMargins, ...wg });
  const trows: { gap: number; okFree: boolean; okAn: boolean }[] = [];
  for (const e of dev) {
    if (!e.word.endsWith('ا')) continue;
    const a = tf.word(e.word), b = tp.word(e.word);
    if (!b.tanvin) continue;
    trows.push({ gap: a.score - b.score, okFree: ok(a.output, e.phon), okAn: ok(b.output, e.phon) });
  }
  let tanvinMargin: number | undefined, bestT = trows.filter((r) => r.okFree).length;
  for (const mg of [0, 0.5, 1, 1.5, 2, 3, 4, 6]) {
    const v = trows.reduce((s, r) => s + +(r.gap <= mg ? r.okAn : r.okFree), 0);
    if (v > bestT) { bestT = v; tanvinMargin = mg; }
  }
  if (log) console.log(`tanvin: ${trows.length} dev candidates · margin ${tanvinMargin ?? 'off'} · dev hits ${bestT} (free ${trows.filter((r) => r.okFree).length})`);
  return { model, affixes, waznMargins, ...wg, ...(tanvinMargin !== undefined ? { tanvinMargin } : {}) };
}

export function accuracy(core: Core, set: Entry[], layers: Layers = {}, beam?: number) {
  let hit = 0, w = 0, wHit = 0;
  for (const e of set) {
    const h = ok(core.word(e.word, layers, {}, beam).output, e.phon);
    hit += +h; const wt = Math.log(1 + e.count); w += wt; if (h) wHit += wt;
  }
  return { exact: (100 * hit) / set.length, weighted: (100 * wHit) / w };
}

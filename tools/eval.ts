/**
 * Held-out evaluation. The test split contains only stems never seen in training
 * (hash split by stem), so it measures generalisation, not memorisation.
 *   exact = rendered Finglish equals the rendered gold pronunciation
 */
import { Core, type Layers } from '../src/core';
import { DATA } from '../src/generated/data';
import { render } from '../src/render';
import { slugify } from '../src/index';
import { SLUG_CASES } from '../test/cases';
import { loadLexicon, splitOf } from './data';

const all = loadLexicon();
const test = all.filter((e) => splitOf(e.word) === 'test');
const core = new Core(DATA);

function score(layers: Layers) {
  let ok = 0, okPh = 0, w = 0, wOk = 0;
  const t = performance.now();
  for (const e of test) {
    const r = core.word(e.word, layers);
    const hit = r.output === render(e.phon);
    ok += +hit; okPh += +(r.phonemes === e.phon);
    const wt = Math.log(1 + e.count); w += wt; if (hit) wOk += wt;
  }
  const ms = performance.now() - t;
  return { exact: (100 * ok) / test.length, phon: (100 * okPh) / test.length, weighted: (100 * wOk) / w, wps: (test.length / ms) * 1000 };
}

const configs: [string, Layers][] = [
  ['model only', { exceptions: false, diacritics: false, morphology: false, wazn: false }],
  ['+ morphology', { exceptions: false, diacritics: false, wazn: false }],
  ['+ wazn', { exceptions: false, diacritics: false }],
  ['+ diacritics', { exceptions: false }],
  ['+ exceptions (full)', {}],
];
console.log(`test words: ${test.length} (unseen stems)\n`);
console.log('layers                 exact%  phon%  freq-weighted%');
let prev = 0;
for (const [name, layers] of configs) {
  const s = score(layers);
  console.log(`${name.padEnd(22)} ${s.exact.toFixed(1).padStart(6)} ${s.phon.toFixed(1).padStart(6)} ${s.weighted.toFixed(1).padStart(8)}   Δ ${(s.exact - prev).toFixed(1)}`);
  prev = s.exact;
}
let pass = 0;
const fails: string[] = [];
for (const [fa, want] of SLUG_CASES) { const got = slugify(fa); if (got === want) pass++; else fails.push(`${fa} → ${got} (want ${want})`); }
console.log(`\nhandmade slug cases: ${pass}/${SLUG_CASES.length}`);
if (process.argv.includes('-v')) console.log(fails.join('\n'));

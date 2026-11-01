/**
 * Output regression guard. `SNAP=1 npx tsx tools/regress.ts` freezes bench/baseline.json;
 * without SNAP it diffs current outputs against it, prints every changed word and fails
 * (exit 1) if any metric drops or any slug case / phrase regresses.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { render } from '../src/render';
import { slugify, transliterate } from '../src/index';
import { SLUG_CASES } from '../test/cases';
import { loadLexicon, splitOf, type Entry } from './data';

export const PHRASES: readonly [string, string][] = [
  ['پارچه های زیبا', 'parche haye ziba'], ['پارچه‌های زیبا', 'parchehaye ziba'], ['درختای بلند', 'derakhtaye boland'],
  ['کتاب‌های من', 'ketabhaye man'], ['پارچه‌های قرمز و آبی', 'parchehaye ghermez va abi'],
  ['کتاب‌ها و دفترهای مدرسه', 'ketabha va daftarhaye madrese'], ['این پارچه‌های', 'in parchehay'],
  ['دانشجوی خوب', 'daneshjuye khub'], ['خانه‌ی بزرگ', 'khaneye bozorg'], ['صدای بلند.', 'sedaye boland.'],
  ['کتاب‌های می‌خرم', 'ketabhay mikharam'], ['زیبایی شهر', 'zibayi shahr'], ['ماهی بزرگ', 'mahi bozorg'],
  ['کتابی خوب', 'ketabi khub'], ['استقامت در اصفهان', 'esteghamat dar esfahan'], ['حتماً بیا!', 'hatman bia!'],
];

const raw = loadLexicon(undefined, undefined, false);
const clean = loadLexicon(undefined, undefined, true);
const pick = (l: Entry[], s: string) => l.filter((e) => splitOf(e.word) === s);
const sets = { dev: [pick(clean, 'dev'), pick(raw, 'dev')], test: [pick(clean, 'test'), pick(raw, 'test')] } as const;

const out: Record<string, string> = {};
for (const [c] of Object.values(sets)) for (const e of c) out[e.word] ??= transliterate(e.word);
for (const [, r] of Object.values(sets)) for (const e of r) out[e.word] ??= transliterate(e.word);
const slugs = SLUG_CASES.map(([fa]) => slugify(fa));
const phrases = PHRASES.map(([fa]) => transliterate(fa));

function metrics(o: Record<string, string>) {
  const m: Record<string, number> = {};
  for (const [name, [c, r]] of Object.entries(sets))
    for (const [tag, list] of [['clean', c], ['raw', r]] as const) {
      let ok = 0, w = 0, wOk = 0;
      for (const e of list) { const hit = o[e.word] === render(e.phon); ok += +hit; const wt = Math.log(1 + e.count); w += wt; if (hit) wOk += wt; }
      m[`${name}.${tag}.exact`] = (100 * ok) / list.length; m[`${name}.${tag}.weighted`] = (100 * wOk) / w;
    }
  const top = [...sets.dev[0]].sort((a, b) => b.count - a.count).slice(0, 400);
  m['dev.top400'] = top.filter((e) => o[e.word] === render(e.phon)).length;
  return m;
}
const cur = { out, slugs, phrases, metrics: metrics(out) };
if (process.env.SNAP) { writeFileSync('bench/baseline.json', JSON.stringify(cur)); console.log('baseline frozen', cur.metrics); process.exit(0); }

const base = JSON.parse(readFileSync('bench/baseline.json', 'utf8')) as typeof cur;
const gold = new Map(clean.map((e) => [e.word, render(e.phon)]));
let bad = false;
const changed = Object.keys(base.out).filter((w) => base.out[w] !== out[w]);
for (const w of changed) {
  const g = gold.get(w), tag = g === undefined ? '' : out[w] === g ? ' +FIXED' : base.out[w] === g ? ' -BROKE' : '';
  console.log(`${w}: ${base.out[w]} → ${out[w]}${tag}`);
}
for (const [k, v] of Object.entries(cur.metrics)) {
  const b = base.metrics[k], d = v - b;
  if (d < -1e-9) bad = true;
  console.log(`${k.padEnd(20)} ${b.toFixed(2)} → ${v.toFixed(2)} ${d ? (d > 0 ? '+' : '') + d.toFixed(2) : ''}`);
}
const reg = (name: string, want: readonly string[], b: string[], c: string[]) => want.forEach((w, i) => { if (b[i] === w && c[i] !== w) { bad = true; console.log(`REGRESSED ${name}: ${c[i]} (want ${w})`); } });
reg('slug', SLUG_CASES.map((x) => x[1]), base.slugs, slugs);
reg('phrase', PHRASES.map((x) => x[1]), base.phrases, phrases);
console.log(`${changed.length} words changed; slugs ${slugs.filter((s, i) => s === SLUG_CASES[i][1]).length}/${SLUG_CASES.length}; phrases ${phrases.filter((s, i) => s === PHRASES[i][1]).length}/${PHRASES.length}`);
if (bad) { console.log('REGRESSION'); process.exit(1); }

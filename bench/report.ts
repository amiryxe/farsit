/**
 * Full benchmark suite → bench/RESULTS.md (pass --print to only print).
 *   npx tsx bench/report.ts [--competitors] [--out FILE]
 * All accuracy numbers are on the held-out TEST split (unseen stems); nothing is tuned on it.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { Core, type Layers } from '../src/core';
import { DATA } from '../src/generated/data';
import { render } from '../src/render';
import { slugify, transliterate } from '../src/index';
import { SLUG_CASES } from '../test/cases';
import { loadLexicon, splitOf } from '../tools/data';

const args = process.argv.slice(2);
const out: string[] = [];
const md = (s = '') => { out.push(s); console.log(s); };
const pct = (x: number) => x.toFixed(2);

const all = loadLexicon();
const test = all.filter((e) => splitOf(e.word) === 'test');
const core = new Core(DATA);
const gold = test.map((e) => render(e.phon));
const wts = test.map((e) => Math.log(1 + e.count));
const W = wts.reduce((a, b) => a + b, 0);

// ---------- accuracy ----------
function acc(f: (w: string) => string, norm: (s: string) => string = (s) => s) {
  let ok = 0, wOk = 0;
  for (let i = 0; i < test.length; i++) if (norm(f(test[i].word)) === norm(gold[i])) { ok++; wOk += wts[i]; }
  return { exact: (100 * ok) / test.length, weighted: (100 * wOk) / W };
}
const OFF = { exceptions: false, diacritics: false, morphology: false, wazn: false };
md('# persian-slug benchmark results');
md();
md(`Generated ${new Date().toISOString()} · Node ${process.version} · ${process.platform}/${process.arch}`);
md();
md(`## Accuracy (test split: ${test.length} words, stems never seen in training)`);
md();
md('Exact = rendered Finglish string equals the rendered gold pronunciation. Weighted = each word weighted by log(1+corpus count).');
md();
md('| layers | exact % (no exceptions) | weighted % (no exceptions) | exact % (with exceptions) | weighted % (with exceptions) |');
md('|---|---|---|---|---|');
const configs: [string, Layers][] = [
  ['model only', { diacritics: false, morphology: false, wazn: false }],
  ['+ morphology', { diacritics: false, wazn: false }],
  ['+ wazn', { diacritics: false }],
  ['+ diacritics (all layers)', {}],
];
for (const [name, l] of configs) {
  const a = acc((w) => core.word(w, { ...l, exceptions: false }).output);
  const b = acc((w) => core.word(w, l).output);
  md(`| ${name} | ${pct(a.exact)} | ${pct(a.weighted)} | ${pct(b.exact)} | ${pct(b.weighted)} |`);
}
md();
md('Leave-one-out (all layers, no exceptions, one layer switched off):');
md();
md('| removed | exact % | Δ |');
md('|---|---|---|');
const fullNo = acc((w) => core.word(w, { exceptions: false }).output).exact;
for (const k of ['morphology', 'wazn', 'diacritics'] as const) {
  const a = acc((w) => core.word(w, { exceptions: false, [k]: false }).output).exact;
  md(`| ${k} | ${pct(a)} | ${(a - fullNo).toFixed(2)} |`);
}
let slugOk = 0, slugOkNo = 0;
for (const [fa, want] of SLUG_CASES) { slugOk += +(slugify(fa) === want); slugOkNo += +(slugify(fa, { layers: { exceptions: false } }) === want); }
md();
md(`Hand-written slug cases: **${slugOk}/${SLUG_CASES.length}** with exceptions, **${slugOkNo}/${SLUG_CASES.length}** without.`);
md();
md(`Exceptions table: ${DATA.exceptions.split('\n').filter(Boolean).length} entries (optional layer, \`layers: { exceptions: false }\`).`);

// ---------- speed ----------
md();
md('## Speed');
md();
const words = readFileSync('data/lexicon.tsv', 'utf8').split('\n').slice(0, 20000).map((l) => l.split('\t')[0]).filter(Boolean);
const coldCore = new Core(DATA);
let t = performance.now();
for (let i = 0; i < 1000; i++) coldCore.word(words[i]);
const coldUs = ((performance.now() - t) * 1000) / 1000;
for (let i = 0; i < 3000; i++) core.word(words[i]);
const runs: number[] = [];
for (let r = 0; r < 3; r++) {
  t = performance.now();
  for (const w of words) core.word(w);
  runs.push(((performance.now() - t) * 1000) / words.length);
}
const warmUs = Math.min(...runs);
const text = Array.from({ length: 200000 }, (_, i) => words[Math.floor(Math.pow(((i * 2654435761) % 1e6) / 1e6, 3) * words.length)]).join(' ');
t = performance.now();
transliterate(text);
const textWps = 200000 / ((performance.now() - t) / 1000);
md('| metric | value |');
md('|---|---|');
md(`| cold (first 1000 words, fresh JIT) | ${coldUs.toFixed(1)} µs/word |`);
md(`| warm unique words (${words.length.toLocaleString('en')}, no memo, best of 3) | ${warmUs.toFixed(1)} µs/word · ${Math.round(1e6 / warmUs).toLocaleString('en')} words/s |`);
md(`| running text (200k tokens, Zipf-like, memo on) | ${Math.round(textWps).toLocaleString('en')} words/s |`);
if (existsSync('dist/index.js')) {
  const loads: number[] = [];
  const snippet = `const t=performance.now();const m=await import(${JSON.stringify(resolve('dist/index.js'))});const a=performance.now();m.transliterate('سلام');const b=performance.now();console.log(a-t,b-a)`;
  for (let i = 0; i < 7; i++) loads.push(...execFileSync(process.execPath, ['--input-type=module', '-e', snippet]).toString().trim().split(' ').map(Number));
  const imp = loads.filter((_, i) => i % 2 === 0).sort((a, b) => a - b), first = loads.filter((_, i) => i % 2 === 1).sort((a, b) => a - b);
  md(`| load: import dist/index.js (median of 7 fresh processes) | ${imp[3].toFixed(1)} ms |`);
  md(`| load: first call incl. model decode (median) | ${first[3].toFixed(1)} ms |`);
}

// ---------- size ----------
md();
md('## Size');
md();
md('| artifact | raw | gzip -9 | brotli |');
md('|---|---|---|---|');
const sz = (name: string, buf: Buffer) => md(`| ${name} | ${(buf.length / 1024).toFixed(1)} KB | ${(gzipSync(buf, { level: 9 }).length / 1024).toFixed(1)} KB | ${(brotliCompressSync(buf).length / 1024).toFixed(1)} KB |`);
if (existsSync('dist/index.js')) sz('dist/index.js (whole library, minified)', readFileSync('dist/index.js'));
sz('model data (src/generated/data.ts)', readFileSync('src/generated/data.ts'));

// ---------- competitors ----------
if (args.includes('--competitors')) {
  const req = createRequire(resolve('bench/competitors/package.json'));
  const pg = req('pinglish');
  const p2p = req('persian-to-pinglish');
  const F2F = req('f2f'); const f2f = new F2F();
  const pin = await import(req.resolve('@pinooxhq/slug').replace(/index\.cjs$/, 'index.js'));
  const ver = (n: string) => JSON.parse(readFileSync(resolve('bench/competitors/node_modules', n, 'package.json'), 'utf8')).version;
  // Fair normalization, applied identically to gold AND every system (ours included):
  //  lowercase, keep a-z only; aa→a, ee→i, oo→u, q→gh, x→kh, w→v, ou→u, ei→ey.
  //  "lenient" additionally collapses doubled letters (gemination) and drops h after a vowel at word end.
  const strict = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '').replace(/aa/g, 'a').replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/ou/g, 'u')
    .replace(/q/g, 'gh').replace(/x/g, 'kh').replace(/w/g, 'v').replace(/ei/g, 'ey').replace(/ghh/g, 'gh');
  const lenient = (s: string) => strict(s).replace(/([a-z])\1+/g, '$1').replace(/([aeiou])h$/, '$1');
  const systems: [string, (w: string) => string][] = [
    ['persian-slug (this, no exceptions)', (w) => core.word(w, { exceptions: false }).output],
    ['persian-slug (this, with exceptions)', (w) => core.word(w).output],
    [`persian-to-pinglish ${ver('persian-to-pinglish')} (default lexicon)`, (w) => p2p.toPinglish(w)],
    [`persian-to-pinglish ${ver('persian-to-pinglish')} (no lexicon)`, (w) => p2p.toPinglish(w, { useDefaultLexicon: false })],
    [`pinglish ${ver('pinglish')}`, (w) => pg(w)],
    [`@pinooxhq/slug ${ver('@pinooxhq/slug')} toFinglish`, (w) => pin.toFinglish(w)],
    [`f2f ${ver('f2f')} simplef2f`, (w) => f2f.simplef2f(w)],
  ];
  md();
  md(`## Head-to-head (same ${test.length} test words)`);
  md();
  md('Every output and every gold string go through the same normalization before comparison, so spelling conventions are not penalised:');
  md('`strict`: lowercase, a–z only, aa→a, ee→i, oo→u, ou→u, q→gh, x→kh, w→v, ei→ey. `lenient`: strict + doubled letters collapsed + final vowel+h → vowel.');
  md('Note: competitors that ship word lists (pinglish, persian-to-pinglish default lexicon, @pinooxhq) may contain test words; ours never saw these stems.');
  md();
  const pgSrc = readFileSync(resolve('bench/competitors/node_modules/pinglish/index.js'), 'utf8');
  const inPg = test.filter((e) => pgSrc.includes('"' + e.word + '"')).length;
  const pkgGz = (files: string[]) => (gzipSync(Buffer.concat(files.map((f) => readFileSync(resolve('bench/competitors/node_modules', f)))), { level: 9 }).length / 1024).toFixed(1) + ' KB';
  const sizes: Record<string, string> = {
    pinglish: pkgGz(['pinglish/index.js']), 'persian-to-pinglish': pkgGz(['persian-to-pinglish/dist/persian-to-pinglish.cjs.js']),
    '@pinooxhq': pkgGz(['@pinooxhq/slug/dist/index.js']), f2f: pkgGz(['f2f/lib/f2f.js']),
    'persian-slug': existsSync('dist/index.js') ? (gzipSync(readFileSync('dist/index.js'), { level: 9 }).length / 1024).toFixed(1) + ' KB' : '?',
  };
  const sizeOf = (n: string) => Object.entries(sizes).find(([k]) => n.startsWith(k))?.[1] ?? '?';
  {
    let inOk = 0, outOk = 0, ourOut = 0;
    test.forEach((e, i) => {
      const hit = strict(String(pg(e.word))) === strict(gold[i]);
      if (pgSrc.includes('"' + e.word + '"')) inOk += +hit;
      else { outOk += +hit; ourOut += +(strict(core.word(e.word, { exceptions: false }).output) === strict(gold[i])); }
    });
    const nOut = test.length - inPg;
    md(`pinglish (352 KB gz) ships a large whole-word dictionary: ${inPg}/${test.length} (${pct((100 * inPg) / test.length)}%) test words appear verbatim in its table; it scores ${pct((100 * inOk) / inPg)}% on those. On the other ${nOut} words pinglish scores **${pct((100 * outOk) / nOut)}%** vs persian-slug (no exceptions) **${pct((100 * ourOut) / nOut)}%**.`);
  }
  md();
  md('| system | strict % | lenient % | weighted strict % | µs/word | main file gz |');
  md('|---|---|---|---|---|---|');
  const sample = test.slice(0, 2000).map((e) => e.word);
  for (const [name, f] of systems) {
    const safe = (w: string) => { try { return String(f(w) ?? ''); } catch { return ''; } };
    const a = acc(safe, strict), b = acc(safe, lenient);
    for (const w of sample.slice(0, 200)) safe(w);
    const t0 = performance.now(); for (const w of sample) safe(w);
    const us = ((performance.now() - t0) * 1000) / sample.length;
    md(`| ${name} | ${pct(a.exact)} | ${pct(b.exact)} | ${pct(a.weighted)} | ${us.toFixed(1)} | ${sizeOf(name)} |`);
  }
}

const i = args.indexOf('--out');
if (!args.includes('--print')) writeFileSync(i >= 0 ? args[i + 1] : 'bench/RESULTS.md', out.join('\n') + '\n');

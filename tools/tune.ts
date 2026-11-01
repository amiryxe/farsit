import { gzipSync } from 'node:zlib';
/** Dev-split experiments: OPTS='{"order":5}' npx tsx tools/tune.ts */
import { Core } from '../src/core';
import { loadLexicon, splitOf } from './data';
import { DEFAULT_OPTIONS } from './learn-model';
import { accuracy, buildData } from './pipeline';

const all = loadLexicon();
const train = all.filter((e) => splitOf(e.word) === 'train');
const dev = all.filter((e) => splitOf(e.word) === 'dev');
const opt = { ...DEFAULT_OPTIONS, ...JSON.parse(process.env.OPTS ?? '{}') };
const data = buildData(train, dev, opt);
const core = new Core(data);
const beam = process.env.BEAM ? +process.env.BEAM : undefined;
const m = accuracy(core, dev, { morphology: false, wazn: false }, beam);
const f = accuracy(core, dev, {}, beam);
const gz = (x: string) => gzipSync(Buffer.from(x, 'utf8'), { level: 9 }).length / 1024;
const M = data.model;
const lm = gz(M.trie) + gz(M.trieProbs) + gz(M.trieBows);
const cx = M.lambda ? gz(M.contexts.join('')) + gz(M.contextProbs.join('')) : 0;
const size = 0;
console.log(`${process.env.OPTS ?? '{}'} beam=${beam ?? 6} | dev model ${m.exact.toFixed(2)} | full ${f.exact.toFixed(2)} (w ${f.weighted.toFixed(2)}) | gz lm ${lm.toFixed(1)} ctx ${cx.toFixed(1)} = ${(lm + cx).toFixed(1)}KB`);
if (process.env.TARGETS) console.log(process.env.TARGETS.split(',').map((w) => `${w}:${core.word(w, {}, {}, beam).output}`).join(' '));

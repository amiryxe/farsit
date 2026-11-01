/** Tanvin gate evaluation on dataset words ending in bare ا (gold "-an" = tanvin). Split by word hash:
 *  "tune" half (rule design) vs "held-out" half; Amir's example words are reported apart and kept out of both. */
import { Core } from '../src/core';
import { DATA } from '../src/generated/data';
import { tanvinReason } from '../src/tanvin';
import { render } from '../src/render';
import { loadLexicon } from './data';
const USER = 'صراحتا نسبتا عمدتا واقعا ضمنا نهایتا حقیقتا شخصا اتفاقا مخصوصا ظاهرا احتمالا لزوما طبیعتا قطعا اخیرا مجددا تدریجا عموما کلا اساسا رسما عملا بعدا قبلا فعلا معمولا دائما مثلا کاملا مستقیما فورا اصلا حتما تقریبا دقیقا'.split(' ');
const NEG = 'آقا دنیا صحرا تنها اینجا آنجا فردا خدا ما شما را دریا زیبا دانا توانا بینا آشنا چرا کجا حالا بالا پیدا هوا صدا سینما بیا'.split(' ');
const h = (s: string) => { let x = 0x811c9dc5; for (const c of s) { x ^= c.charCodeAt(0); x = Math.imul(x, 0x01000193); } return (x >>> 0) / 2 ** 32; };
const core = new Core(DATA);
const all = loadLexicon().filter((e) => e.word.endsWith('ا') && e.word.length >= 2 && !USER.includes(e.word) && !NEG.includes(e.word));
const part = process.argv[2] ?? 'heldout';
const set = all.filter((e) => (h('tanvin:' + e.word) < 0.5) === (part === 'tune'));
let tp = 0, fp = 0, fn = 0, tn = 0, exactPos = 0;
const fps: string[] = [], fns: string[] = [];
for (const e of set) {
  const gold = e.phon.endsWith('an') && (!e.word.endsWith('نا') || e.phon.endsWith('nan'));
  const pred = !!core.word(e.word).tanvin;
  if (gold && pred) { tp++; if (core.word(e.word).output === render(e.phon)) exactPos++; }
  else if (pred) { fp++; fps.push(`${e.word}:${render(e.phon)}`); }
  else if (gold) { fn++; fns.push(`${e.word}:${render(e.phon)}`); } else tn++;
}
console.log(`${part}: ${set.length} words (${tp + fn} tanvin, ${fp + tn} not) · precision ${(100 * tp / (tp + fp)).toFixed(1)}% · recall ${(100 * tp / (tp + fn)).toFixed(1)}% · exact output on caught tanvin ${exactPos}/${tp}`);
console.log('FP:', fps.slice(0, 60).join(' ')); console.log('FN:', fns.join(' '));
if (process.argv.includes('--examples')) for (const w of [...USER, ...NEG]) console.log(w, core.word(w).output, tanvinReason(w) ?? '-');

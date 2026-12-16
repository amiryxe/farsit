import { isPersianLetter } from './alphabet';
import { addConstraint, toFilters, type Constraints } from './constraints';
import { diacriticConstraints } from './diacritics';
import { Model, type DecodeResult, type ModelData } from './model';
import { morphologyConstraints, type AffixTable, type Segment } from './morphology';
import { orthographicConstraints } from './orthography';
import { normalize, splitDiacritics } from './normalize';
import { render, type RenderOptions } from './render';
import { tanvinReason, tanvinShape } from './tanvin';
import { FUNCTION_WORDS } from './function-words';
import { marginKey, matchWazn, offKey, shortWaznMatch, SHORT_WAZN_MARGINS, waznConstraints, type WaznMatch } from './wazn';

export interface Layers {
  diacritics?: boolean;
  morphology?: boolean;
  wazn?: boolean;
}

export interface WordTrace {
  input: string;
  letters: string;
  /** True when the word is one of the fixed FUNCTION_WORDS. */
  functionWord?: boolean;
  /** True when implicit tanvin (-an) was applied. */
  tanvin?: boolean;
  segments: Segment[];
  wazn?: { name: string; root: string; accepted: boolean; scoreGap: number };
  /** Per letter: chosen label, phonemes and what constrained it. */
  steps: { letter: string; label: string; constraints: { source: string; note: string }[] }[];
  phonemes: string;
  output: string;
  score: number;
}

export interface CoreData {
  model: ModelData;
  /** Learned ZWNJ affixes (see morphology.ts). */
  affixes: AffixTable;
  /** Accept margin per wazn name (log-prob units). Missing = disabled. */
  waznMargins: Readonly<Record<string, number>>;
  /** Skip wazn when the free decode of a one-segment word is fully familiar (no back-off) and this confident (log-prob per letter). */
  waznGate?: number;
  /** Pattern + ending pairs ("تفعّل+ه") switched off: on the training words they almost never hold. */
  waznOff?: readonly string[];
}

const ALL: Required<Layers> = { diacritics: true, morphology: true, wazn: true };

export class Core {
  readonly model: Model;

  private readonly waznOff: ReadonlySet<string>;

  constructor(readonly data: CoreData) {
    this.model = new Model(data.model);
    this.waznOff = new Set(data.waznOff ?? []);
  }

  /** Pronounce one Persian word (letters + optional harakat + ZWNJ). `beam` is the Viterbi beam width. */
  word(word: string, layers: Layers = ALL, opt: RenderOptions = {}, beam = 8): WordTrace {
    const L = { ...ALL, ...layers };
    const { letters, marks } = splitDiacritics(word);
    const base = { input: word, letters, segments: [] as Segment[] };
    const hasMarks = marks.some(Boolean);
    if (!hasMarks && Object.hasOwn(FUNCTION_WORDS, letters)) {
      const p = FUNCTION_WORDS[letters];
      return { ...base, functionWord: true, phonemes: p, output: render(p, opt), score: 0,
        segments: [{ text: letters, start: 0, kind: 'stem' }],
        steps: [...letters].map((letter) => ({ letter, label: '', constraints: [] })) };
    }
    let cs: Constraints = [];
    if (L.diacritics && hasMarks) diacriticConstraints(letters, marks, cs);
    orthographicConstraints(letters, cs);
    const segments = L.morphology ? morphologyConstraints(letters, cs, this.data.affixes) : [{ text: letters, start: 0, kind: 'stem' as const }];
    const single = segments.length === 1;

    let result = this.model.decode(letters, toFilters(cs), beam);
    let wazn: WordTrace['wazn'];
    if (L.wazn && !this.gated(letters, single, result)) {
      const w = this.bestWazn(letters, segments, cs, result, beam, !hasMarks);
      if (w) { wazn = w.trace; if (w.r) { result = w.r; cs = w.cs; } }
    }

    let tanvin = false;
    if (L.wazn && !hasMarks && single) {
      const last = letters.length - 1;
      if (result.labels[last] !== 'an') {
        // implicit tanvin (کاملا → kamelan): structural gate, then the stem's own reading + "an"
        const r = this.implicitTanvin(letters, layers, beam, cs, result);
        if (r) { result = r; tanvin = true; }
      } else if (letters.length >= 4 && letters.endsWith('ا')) {
        // the model read the tanvin by itself: still enforce the ta-marbuta shape (صراحتا sarahatan, not serahatan)
        const shape = tanvinShape(letters);
        if (shape.some((k) => !k.test(result.labels[k.at]))) {
          const r = this.model.decode(letters, toFilters(withTanvin(cs, last, shape)), beam);
          if (r.labels.length && r.score > -Infinity) { result = r; tanvin = true; }
        }
      }
    }

    const phonemes = result.labels.join('');
    return {
      ...base, segments, wazn, tanvin, phonemes, output: render(phonemes, opt), score: result.score,
      steps: [...letters].map((letter, i) => ({
        letter, label: result.labels[i] ?? '',
        constraints: (cs[i] ?? []).map(({ source, note }) => ({ source, note })),
      })),
    };
  }

  /** Confidence gate: leave a one-segment word to the model when its free decode is confident and fully familiar. */
  private gated(letters: string, single: boolean, r: DecodeResult): boolean {
    const gate = this.data.waznGate;
    return gate !== undefined && single && r.score / letters.length > gate && this.model.familiarity(letters, r.labels) === 1;
  }

  /** Try every matching pattern on the stem; the best-scoring one within its score margin wins. */
  private bestWazn(letters: string, segments: Segment[], cs: Constraints, free: DecodeResult, beam: number, shortRoots: boolean) {
    const stem = segments.find((s) => s.kind === 'stem');
    if (!stem) return;
    let best: { m: WaznMatch; r: DecodeResult; cs: Constraints; gap: number } | undefined;
    let shown: { m: WaznMatch; gap: number } | undefined;
    const matches = matchWazn(stem.text, stem.start, (w) => w.name in this.data.waznMargins);
    const short = shortRoots ? shortWaznMatch(stem.text, free.labels, stem.start) : undefined;
    if (short) matches.push(short);
    for (const m of matches) {
      if (m.suffix === 'ا') continue; // tanvin has its own rule
      if (this.waznOff.has(offKey(m))) continue;
      const c2 = copy(cs);
      waznConstraints(m, c2);
      const r = this.model.decode(letters, toFilters(c2), beam);
      // A missing graphone can make the decoder relax an impossible filter.
      // Such a path is not evidence for the proposed short-root pattern.
      if (m === short && (!Number.isFinite(r.score) || !r.labels.every((l, i) => (c2[i] ?? []).every((k) => k.test(l))))) continue;
      const gap = free.score - r.score;
      if (!shown || gap < shown.gap) shown = { m, gap };
      if (gap <= (this.data.waznMargins[marginKey(m)] ?? SHORT_WAZN_MARGINS[m.wazn.name] ?? -Infinity) && (!best || r.score > best.r.score)) best = { m, r, cs: c2, gap };
    }
    const pick = best ?? shown;
    if (!pick) return;
    return { trace: { name: pick.m.wazn.name, root: pick.m.root, accepted: !!best, scoreGap: pick.gap }, r: best?.r, cs: best?.cs ?? cs };
  }

  /** Implicit tanvin on a word ending in bare ا, or undefined when the structural gate says no. */
  private implicitTanvin(letters: string, layers: Layers, beam: number, cs: Constraints, free: DecodeResult): DecodeResult | undefined {
    const why = tanvinReason(letters);
    if (!why) return;
    // فُعَلاء broken plural read (علما olama, رقبا roghaba)
    if (letters.length === 4 && /o$/.test(free.labels[0]) && /a$/.test(free.labels[1])) return;
    const stem = this.word(letters.slice(0, -1), layers, {}, beam);
    // ta marbuta: the stem must read …at (nesbat, omdat); derakht has no a before ت
    if (why.startsWith('ta marbuta') && !/a$/.test(stem.steps[letters.length - 3].label)) return;
    // two readings compete on the model's score: the stem's reading + "an", and a full decode with
    // the last ا forced to "an" (the model then sees the tanvin context)
    const last = letters.length - 1;
    const fixed: Constraints = [...letters].map((_, i) => {
      const l = i < last ? stem.steps[i].label : 'an';
      return [{ source: 'wazn', note: 'implicit tanvin', test: (x: string) => x === l }];
    });
    const a = this.model.decode(letters, toFilters(fixed), beam);
    const shape = tanvinShape(letters);
    const b = this.model.decode(letters, toFilters(withTanvin(cs, last, shape)), beam);
    const pick = !shape.length && a.labels.length && a.score >= b.score ? a : b.labels.length ? b : a;
    return pick.labels.length ? pick : undefined;
  }
}

const copy = (cs: Constraints): Constraints => cs.map((x) => (x ? [...x] : x));

/** `cs` plus "last letter reads -an" and the tanvin shape constraints. */
function withTanvin(cs: Constraints, last: number, shape: ReturnType<typeof tanvinShape>): Constraints {
  const c2 = copy(cs);
  addConstraint(c2, last, { source: 'wazn', note: 'implicit tanvin → an', test: (l) => l === 'an' });
  for (const k of shape) addConstraint(c2, k.at, { source: 'wazn', note: 'implicit tanvin shape', test: k.test });
  return c2;
}

/** The diacritic + morphology constraints `Core.word` would use (training/tuning helper). */
export function constraintsFor(core: Core, word: string, layers: Layers = {}) {
  const L = { ...ALL, ...layers };
  const { letters, marks } = splitDiacritics(word);
  const cs: Constraints = [];
  if (L.diacritics && marks.some(Boolean)) diacriticConstraints(letters, marks, cs);
  orthographicConstraints(letters, cs);
  if (L.morphology) morphologyConstraints(letters, cs, core.data.affixes);
  return { letters, cs };
}

/** Split text into Persian words and everything else. */
export function tokenize(text: string): { text: string; persian: boolean }[] {
  const norm = normalize(text);
  const out: { text: string; persian: boolean }[] = [];
  let cur = '', curP = false;
  for (const ch of norm) {
    const code = ch.charCodeAt(0);
    const p = isPersianLetter(ch) || (code >= 0x064b && code <= 0x0652) || code === 0x0670;
    if (cur && p !== curP) { out.push({ text: cur, persian: curP }); cur = ''; }
    cur += ch; curP = p;
  }
  if (cur) out.push({ text: cur, persian: curP });
  return out;
}

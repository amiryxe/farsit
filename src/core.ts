import { isPersianLetter } from './alphabet';
import { addConstraint, toFilters, type Constraints } from './constraints';
import { diacriticConstraints } from './diacritics';
import { Model, type ModelData } from './model';
import { morphologyConstraints, type AffixTable, type Segment } from './morphology';
import { normalize, splitDiacritics } from './normalize';
import { render, type RenderOptions } from './render';
import { tanvinReason, tanvinShape } from './tanvin';
import { FUNCTION_WORDS } from './function-words';
import { marginKey, matchWazn, waznConstraints, type WaznMatch } from './wazn';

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
  /** Implicit tanvin: a word ending in bare ا may read -an (کاملا → kamelan) when that decode
   *  scores within this margin of the best one. Tuned on dev; undefined = off. */
  tanvinMargin?: number;
  /** Skip wazn when the free decode of a one-segment word is fully familiar (no back-off) and this confident (log-prob per letter). */
  waznGate?: number;
}

const ALL: Required<Layers> = { diacritics: true, morphology: true, wazn: true };

export class Core {
  readonly model: Model;

  constructor(readonly data: CoreData) {
    this.model = new Model(data.model);
  }

  /** Pronounce one already-normalised Persian word (letters + harakat + ZWNJ). */
  /** Structural tanvin gate plus a check of the stem's own reading (درختا: درخت is derakht, no a before ت). */
  private tanvinOk(letters: string, layers: any, beam: number, fw: any): boolean {
    const why = tanvinReason(letters);
    if (!why) return false;
    // ta marbuta: the stem must read …at (nesbat, omdat); derakht has no a before ت
    if (why.startsWith('ta marbuta') && !/a$/.test(this.word(letters.slice(0, -1), layers, {}, beam).steps[letters.length - 3].label)) return false;
    return true;
  }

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
    const cs: Constraints = [];
    if (L.diacritics && hasMarks) diacriticConstraints(letters, marks, cs);
    const segments = L.morphology ? morphologyConstraints(letters, cs, this.data.affixes) : [{ text: letters, start: 0, kind: 'stem' as const }];

    let result = this.model.decode(letters, toFilters(cs), beam);
    let wazn: WordTrace['wazn'];
    const gate = this.data.waznGate;
    if (L.wazn && !(gate !== undefined && segments.length === 1 && result.score / letters.length > gate && this.model.familiarity(letters, result.labels) === 1)) {
      const stem = segments.find((s) => s.kind === 'stem');
      if (stem) {
        // every matching pattern is tried; the best-scoring one within its own margin wins
        let best: { m: WaznMatch; r: typeof result; cs: Constraints; gap: number } | undefined;
        let shown: { m: WaznMatch; gap: number } | undefined;
        for (const m of matchWazn(stem.text, stem.start, (w) => w.name in this.data.waznMargins)) {
          if (m.suffix === 'ا') continue; // tanvin has its own rule below
          const c2: Constraints = cs.map((x) => (x ? [...x] : x));
          waznConstraints(m, c2);
          const r = this.model.decode(letters, toFilters(c2), beam);
          const gap = result.score - r.score;
          if (!shown || gap < shown.gap) shown = { m, gap };
          if (gap <= (this.data.waznMargins[marginKey(m)] ?? -Infinity) && (!best || r.score > best.r.score)) best = { m, r, cs: c2, gap };
        }
        const pick = best ?? shown;
        if (pick) wazn = { name: pick.m.wazn.name, root: pick.m.root, accepted: !!best, scoreGap: pick.gap };
        if (best) { result = best.r; cs.length = 0; cs.push(...best.cs); }
      }
    }
    let tanvin = false;
    // implicit tanvin (کاملا → kamelan, صراحتا → sarahatan): structural gate, then stem reading + "an"
    if (L.wazn && !hasMarks && result.labels[letters.length - 1] !== 'an' && segments.length === 1 && this.tanvinOk(letters, layers, beam, result) && !(/* فُعَلاء broken plural read (علما olama, رقبا roghaba) */ letters.length === 4 && /o$/.test(result.labels[0]) && /a$/.test(result.labels[1]))) {
      // two readings compete on the model's score: the stem read on its own + "an", and a full decode
      // with the last ا forced to "an" (the model then sees the tanvin context)
      const st = this.word(letters.slice(0, -1), layers, {}, beam);
      const fixed: Constraints = [...letters].map((_, i) => {
        const l = i < letters.length - 1 ? st.steps[i].label : 'an';
        return [{ source: 'wazn', note: 'implicit tanvin', test: (x: string) => x === l }];
      });
      const a = this.model.decode(letters, toFilters(fixed), beam);
      const c2: Constraints = cs.map((x) => (x ? [...x] : x));
      addConstraint(c2, letters.length - 1, { source: 'wazn', note: 'implicit tanvin → an', test: (l) => l === 'an' });
      const shape = tanvinShape(letters);
      for (const k of shape) addConstraint(c2, k.at, { source: 'wazn', note: 'implicit tanvin shape', test: k.test });
      const bR = this.model.decode(letters, toFilters(c2), beam);
      const pick = !shape.length && a.labels.length && a.score >= bR.score ? a : bR.labels.length ? bR : a;
      if (pick.labels.length) { result = pick; tanvin = true; }
    }
    // the model read the tanvin by itself: still enforce the ta-marbuta shape (صراحتا sarahatan, not serahatan)
    if (!tanvin && L.wazn && !hasMarks && segments.length === 1 && letters.length >= 4 && letters.endsWith('ا') && result.labels[letters.length - 1] === 'an') {
      const shape = tanvinShape(letters);
      if (shape.some((k) => !k.test(result.labels[k.at]))) {
        const c2: Constraints = cs.map((x) => (x ? [...x] : x));
        addConstraint(c2, letters.length - 1, { source: 'wazn', note: 'implicit tanvin → an', test: (l) => l === 'an' });
        for (const k of shape) addConstraint(c2, k.at, { source: 'wazn', note: 'implicit tanvin shape', test: k.test });
        const r = this.model.decode(letters, toFilters(c2), beam);
        if (r.labels.length && r.score > -Infinity) { result = r; tanvin = true; }
      }
    }
    const tm = tanvin ? undefined : this.data.tanvinMargin;
    if (tm !== undefined && L.wazn && !hasMarks && letters.length >= 4 && letters.endsWith('ا') && letters[letters.length - 2] !== 'ا') {
      const c2: Constraints = cs.map((x) => (x ? [...x] : x));
      addConstraint(c2, letters.length - 1, { source: 'wazn', note: 'implicit tanvin → an', test: (l) => l === 'an' });
      const r = this.model.decode(letters, toFilters(c2), beam);
      if (result.labels[letters.length - 1] !== 'an' && result.score - r.score <= tm) { result = r; tanvin = true; cs.length = 0; cs.push(...c2); }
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
}

/** The diacritic + morphology constraints `Core.word` would use (training/tuning helper). */
export function constraintsFor(core: Core, word: string, layers: Layers = {}) {
  const L = { ...ALL, ...layers };
  const { letters, marks } = splitDiacritics(word);
  const cs: Constraints = [];
  if (L.diacritics && marks.some(Boolean)) diacriticConstraints(letters, marks, cs);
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

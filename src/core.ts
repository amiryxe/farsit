import { isPersianLetter } from './alphabet';
import { toFilters, type Constraints } from './constraints';
import { diacriticConstraints } from './diacritics';
import { Model, type ModelData } from './model';
import { morphologyConstraints, type AffixTable, type Segment } from './morphology';
import { normalize, splitDiacritics } from './normalize';
import { render, type RenderOptions } from './render';
import { matchWazn, waznConstraints, type WaznMatch } from './wazn';

export interface Layers {
  exceptions?: boolean;
  diacritics?: boolean;
  morphology?: boolean;
  wazn?: boolean;
}

export interface WordTrace {
  input: string;
  letters: string;
  /** Final source of the answer. */
  via: 'exception' | 'model';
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
  /** "word\tphonemes" lines. */
  exceptions: string;
  /** Learned ZWNJ affixes (see morphology.ts). */
  affixes: AffixTable;
  /** Accept margin per wazn name (log-prob units). Missing = disabled. */
  waznMargins: Readonly<Record<string, number>>;
}

const ALL: Required<Layers> = { exceptions: true, diacritics: true, morphology: true, wazn: true };

export class Core {
  readonly model: Model;
  private readonly exceptions = new Map<string, string>();

  constructor(readonly data: CoreData) {
    this.model = new Model(data.model);
    for (const line of data.exceptions.split('\n')) {
      const t = line.indexOf('\t');
      if (t > 0) this.exceptions.set(line.slice(0, t), line.slice(t + 1));
    }
  }

  /** Pronounce one already-normalised Persian word (letters + harakat + ZWNJ). */
  word(word: string, layers: Layers = ALL, opt: RenderOptions = {}, beam = 8): WordTrace {
    const L = { ...ALL, ...layers };
    const { letters, marks } = splitDiacritics(word);
    const base = { input: word, letters, segments: [] as Segment[] };
    const hasMarks = marks.some(Boolean);
    if (L.exceptions && !hasMarks) {
      const p = this.exceptions.get(letters);
      if (p !== undefined) {
        return { ...base, via: 'exception', steps: [], phonemes: p, output: render(p, opt), score: 0,
          segments: [{ text: letters, start: 0, kind: 'stem' }] };
      }
    }
    const cs: Constraints = [];
    if (L.diacritics && hasMarks) diacriticConstraints(letters, marks, cs);
    const segments = L.morphology ? morphologyConstraints(letters, cs, this.data.affixes) : [{ text: letters, start: 0, kind: 'stem' as const }];

    let result = this.model.decode(letters, toFilters(cs), beam);
    let wazn: WordTrace['wazn'];
    if (L.wazn) {
      const stem = segments.find((s) => s.kind === 'stem');
      if (stem) {
        // every matching pattern is tried; the best-scoring one within its own margin wins
        let best: { m: WaznMatch; r: typeof result; cs: Constraints; gap: number } | undefined;
        let shown: { m: WaznMatch; gap: number } | undefined;
        for (const m of matchWazn(stem.text, stem.start, (w) => w.name in this.data.waznMargins)) {
          const c2: Constraints = cs.map((x) => (x ? [...x] : x));
          waznConstraints(m, c2);
          const r = this.model.decode(letters, toFilters(c2), beam);
          const gap = result.score - r.score;
          if (!shown || gap < shown.gap) shown = { m, gap };
          if (gap <= this.data.waznMargins[m.wazn.name] && (!best || r.score > best.r.score)) best = { m, r, cs: c2, gap };
        }
        const pick = best ?? shown;
        if (pick) wazn = { name: pick.m.wazn.name, root: pick.m.root, accepted: !!best, scoreGap: pick.gap };
        if (best) { result = best.r; cs.length = 0; cs.push(...best.cs); }
      }
    }
    const phonemes = result.labels.join('');
    return {
      ...base, via: 'model', segments, wazn, phonemes, output: render(phonemes, opt), score: result.score,
      steps: [...letters].map((letter, i) => ({
        letter, label: result.labels[i] ?? '',
        constraints: (cs[i] ?? []).map(({ source, note }) => ({ source, note })),
      })),
    };
  }
}

/** The diacritic + morphology constraints `Core.word` would use (training/tuning helper). */
export function constraintsFor(core: Core, word: string, layers: Layers = { exceptions: false }) {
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

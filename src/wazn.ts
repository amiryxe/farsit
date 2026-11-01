import { CONSONANT } from './alphabet';
import { addConstraint, type Constraints } from './constraints';

/**
 * Arabic wazn (وزن) layer.
 *
 * Most Arabic loanwords in Persian are a three-letter root poured into a pattern:
 * استقامت = است + ق ا م + ت on the pattern استفاله‌ت → "esteghamat".
 * A pattern is written with ف ع ل as root slots; every letter gets a label template:
 *   "?e" fixed label · "*" root consonant, no vowel · "*a" root + a · "**e" doubled root + e.
 *
 * Pattern matching only proposes; the statistical model decides. A pattern is accepted
 * when the constrained decode scores within `margin` of the free decode. Margins are
 * tuned on the dev set by tools/train.ts; patterns that do not help are switched off.
 */
export interface Wazn {
  name: string;
  /** Pattern letters, root slots as ف ع ل. */
  form: string;
  /** One label template per letter of `form`. */
  labels: readonly string[];
  /** Broken plurals (اخبار، مناطق) never take a second, sound plural ending (ات، ین، ون). */
  brokenPlural?: boolean;
  /** Only used as the stem of an implicit tanvin (فعلاً). */
  tanvinOnly?: boolean;
  /** Root must contain a letter only Arabic loans use (ث ح ذ ص ض ط ظ ع ق غ): keeps Persian فردا out. */
  arabicOnly?: boolean;
}

export const WAZNS: readonly Wazn[] = [
  { name: 'استفعال', form: 'استفعال', labels: ['?e', 's', 'te', '*', '*', 'A', '*'] },
  { name: 'استفاله', form: 'استفال', labels: ['?e', 's', 'te', '*', 'A', '*a'] },
  { name: 'افتعال', form: 'افتعال', labels: ['?e', '*', 'te', '*', 'A', '*'] },
  { name: 'انفعال', form: 'انفعال', labels: ['?e', 'n', '*e', '*', 'A', '*'] },
  { name: 'تفعیل', form: 'تفعیل', labels: ['ta', '*', '*', 'i', '*'] },
  { name: 'تفاعل', form: 'تفاعل', labels: ['ta', '*', 'A', '*o', '*'] },
  { name: 'تفعّل', form: 'تفعل', labels: ['ta', '*a', '**o', '*'] },
  { name: 'مفعول', form: 'مفعول', labels: ['ma', '*', '*', 'u', '*'] },
  { name: 'مستفعل', form: 'مستفعل', labels: ['mo', 's', 'ta', '*', '*e', '*'] },
  { name: 'مستفعَل', form: 'مستفعل', labels: ['mo', 's', 'ta', '*', '*a', '*'] },
  { name: 'متفعّل', form: 'متفعل', labels: ['mo', 'te', '*a', '**e', '*'] },
  { name: 'متفاعل', form: 'متفاعل', labels: ['mo', 'te', '*', 'A', '*e', '*'] },
  { name: 'مفاعله', form: 'مفاعله', labels: ['mo', '*', 'A', '*e', '*', 'e'] },
  { name: 'مفاعیل', form: 'مفاعیل', labels: ['ma', '*', 'A', '*', 'i', '*'], brokenPlural: true },
  { name: 'مفعِل', form: 'مفعل', labels: ['mo', '*', '*e', '*'] },
  { name: 'فاعل', form: 'فاعل', labels: ['*', 'A', '*e', '*'] },
  { name: 'فعیل', form: 'فعیل', labels: ['*a', '*', 'i', '*'] },
  { name: 'فعال', form: 'فعال', labels: ['*a', '*', 'A', '*'] },
  { name: 'فعول', form: 'فعول', labels: ['*o', '*', 'u', '*'] },
  { name: 'افعال', form: 'افعال', labels: ['?a', '*', '*', 'A', '*'], brokenPlural: true },
  { name: 'اِفعال', form: 'افعال', labels: ['?e', '*', '*', 'A', '*'] },
  { name: 'تفعیله', form: 'تفعیله', labels: ['ta', '*', '*', 'i', '*', 'e'] },
  { name: 'مفعله', form: 'مفعله', labels: ['ma', '*', '*a|e', '*', 'e'] },
  { name: 'مفعِّل', form: 'مفعل', labels: ['mo', '*a', '**e', '*'] },
  { name: 'مفعَّل', form: 'مفعل', labels: ['mo', '*a', '**a', '*'] },
  { name: 'فعّال', form: 'فعال', labels: ['*a', '**', 'A', '*'] },
  { name: 'افعل', form: 'افعل', labels: ['?a', '*', '*a', '*'] },
  { name: 'مفاعل', form: 'مفاعل', labels: ['ma', '*', 'A', '*e', '*'], brokenPlural: true },
  // bare فَعل (اصل، حتم، فور) is far too common to apply alone; it only anchors an implicit tanvin (اصلا → aslan)
  { name: 'فعل', form: 'فعل', labels: ['*a', '*', '*'], tanvinOnly: true, arabicOnly: true },
  { name: 'اعل', form: 'اعل', labels: ['?a', '*', '*'], tanvinOnly: true, arabicOnly: true },
  { name: 'فول', form: 'فول', labels: ['*', 'o', '*'], tanvinOnly: true },
  { name: 'مستفیل', form: 'مستفیل', labels: ['mo', 's', 'ta', '*', 'i', '*'] },
  { name: 'فعلاء', form: 'فعلا', labels: ['*o', '*', '*a', 'A'] },
];

/** Optional endings after a pattern (fixed labels; the last root letter takes `rootVowel`). */
const SUFFIXES: readonly { text: string; labels: readonly string[]; rootVowel: string; plural?: boolean }[] = [
  { text: '', labels: [], rootVowel: '' },
  { text: 'ت', labels: ['t'], rootVowel: 'a' },
  { text: 'ه', labels: ['e'], rootVowel: '' },
  { text: 'ی', labels: ['i'], rootVowel: '' },
  { text: 'ات', labels: ['A', 't'], rootVowel: '', plural: true },
  { text: 'ین', labels: ['i', 'n'], rootVowel: '', plural: true },
  // implicit tanvin on an adverb built from a pattern word: کامل+ا → kamelan, دقیق+ا → daghighan
  { text: 'ا', labels: ['an'], rootVowel: '', plural: true },
  { text: 'ون', labels: ['u', 'n'], rootVowel: '', plural: true },
];

const SLOTS = 'فعل';
const rootValue = (ch: string): string | undefined => (ch === 'ع' ? '?' : CONSONANT[ch]);

export interface WaznMatch { wazn: Wazn; root: string; suffix: string; labels: string[]; start: number }

/** All patterns that fit `stem` (located at `start` in the word). */
export function matchWazn(stem: string, start = 0, enabled?: (w: Wazn) => boolean): WaznMatch[] {
  const out: WaznMatch[] = [];
  for (const wazn of WAZNS) {
    if (enabled && !enabled(wazn)) continue;
    const { form } = wazn;
    for (const suf of SUFFIXES) {
      if (stem.length !== form.length + suf.text.length || !stem.endsWith(suf.text)) continue;
      if (suf.plural && wazn.brokenPlural) continue;
      if (wazn.tanvinOnly && suf.text !== 'ا') continue;
      const labels: string[] = [];
      let root = '';
      let ok = true;
      for (let i = 0; i < form.length && ok; i++) {
        const t = wazn.labels[i], ch = stem[i];
        if (SLOTS.includes(form[i])) {
          const v = rootValue(ch);
          if (!v) { ok = false; break; }
          root += ch;
          const doubled = t.startsWith('**');
          let vowel = t.slice(doubled ? 2 : 1);
          if (i === form.length - 1 && suf.rootVowel && !vowel) vowel = suf.rootVowel;
          // a doubled glottal stop is not a thing; ع as root is realised "?" (later dropped)
          // `*a|e`: either vowel is allowed (alternatives joined by |)
          labels.push(vowel.split('|').map((x) => (doubled ? v + v : v) + x).join('|'));
        } else if (ch === form[i]) {
          labels.push(i === form.length - 1 && suf.rootVowel && /^[^aeoAiu?]+$/.test(t) ? t + suf.rootVowel : t);
        } else ok = false;
      }
      if (ok && wazn.arabicOnly && !/[ثحذصضطظعقغ]/.test(root)) ok = false;
      if (!ok || root.length !== [...form].filter((c) => SLOTS.includes(c)).length) continue;
      out.push({ wazn, root, suffix: suf.text, labels: [...labels, ...suf.labels], start });
    }
  }
  return out;
}

/** Which dev-tuned margin governs a match: tanvin adverbs (کاملا) get their own, shared by all patterns. */
export const marginKey = (m: WaznMatch): string => (m.suffix === 'ا' ? 'tanvin' : m.wazn.name);

export function waznConstraints(m: WaznMatch, cs: Constraints): void {
  m.labels.forEach((l, j) =>
    addConstraint(cs, m.start + j, { source: 'wazn', note: `${m.wazn.name} (${[...m.root].join('-')})`, test: l.includes('|') ? (x) => l.split('|').includes(x) : (x) => x === l }),
  );
}

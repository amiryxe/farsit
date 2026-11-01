/**
 * Implicit tanvin (فعلاً written without its mark: کاملا → kamelan, صراحتا → sarahatan), decided from
 * word structure only — no word lists. The stem (word minus final ا) must look Arabic:
 *   • a ta-marbuta noun …ت whose base is Arabic-looking (صراحت، نسبت، نهایت، طبیعت), or
 *   • a fit to one of the Arabic patterns (all babs, masdars, participles), where the plain
 *     unprefixed shapes (فَعل، فاعل، فعیل، فعول، فعال) also need Arabic evidence: an Arabic-only letter
 *     or a hamza-initial root (اخیر، اساس);
 * and it must not carry Persian-only traits (گ چ پ ژ, آ- initial, ending in a vowel letter, compounds).
 */
import { WAZNS } from './wazn';

const PERSIAN_ONLY = /[گچپژ]/;
/** Letters (and hamza seats) that occur essentially only in Arabic loans. */
const ARABIC = /[ثحذصضطظعقغءئؤأإ]/;
const SLOTS = 'فعل';
const VOWEL_LETTER = /[اویآ]/;

/** Shapes the stem may take: every derived/plain pattern except broken plurals, plus bare فَعل and hollow فول. */
const SHAPES: { name: string; form: string }[] = [
  ...WAZNS.filter((w) => !w.brokenPlural && !w.tanvinOnly && w.name !== 'فعلاء').map((w) => ({ name: w.name, form: w.form })),
  { name: 'فعل', form: 'فعل' },
  { name: 'فول', form: 'فول' },
];

/** Does `s` fit `form`? Slots take any consonant letter; ا only as a hamza in first position; و/ی as consonants. */
function fits(s: string, form: string): boolean {
  if (s.length !== form.length) return false;
  for (let i = 0; i < form.length; i++) {
    if (SLOTS.includes(form[i])) {
      if (s[i] === 'آ' || (s[i] === 'ا' && i > 0)) return false;
      // in derived forms the first radical after the prefix is a real consonant (موتور، مهمون are not مفعول)
      if (form[i] === 'ف' && i > 0 && /[وی]/.test(s[i])) return false;
    } else if (s[i] !== form[i]) return false;
  }
  return true;
}

/** Derived forms with the last root slot replaced by ا: افتعا، تفاعا، مفعا، افعا … */
const DEFECTIVE = [...new Set(WAZNS.filter((w) => !SLOTS.includes(w.form[0]) && w.form.length >= 4 && w.form.endsWith('ل'))
  .map((w) => (w.form.endsWith('ال') ? w.form.slice(0, -1) : w.form.slice(0, -1) + 'ا')))];
const fitsConsonants = (w: string, form: string) => fits(w, form) && [...form].every((c, i) => !SLOTS.includes(c) || !VOWEL_LETTER.test(w[i]));

const arabicBase = (b: string) =>
  ARABIC.test(b) || (b.length >= 3 && b.endsWith('ی')) /* -یّت / -ایت abstract nouns: نهایت، اهمیت */ || SHAPES.some((p) => fits(b, p.form) && (!SLOTS.includes(p.form[0]) || p.form === 'فعل' && !VOWEL_LETTER.test(b.slice(1))));

export function tanvinReason(w: string): string | undefined {
  if (w.length < 4 || !w.endsWith('ا') || /[\u200c ]/.test(w)) return;
  const s = w.slice(0, -1);
  if (PERSIAN_ONLY.test(s) || s[0] === 'آ' || /[اویهة]$/.test(s)) return;
  // …جا is the Persian 'place' compound (هرجا، جابجا، درجا، اینجا)
  // (تفعیل تدریجا keeps its ی before ج)
  if (s.endsWith('ج') && s[s.length - 2] !== 'ی') return;
  // defective masdars/participles of weak roots: the word itself is a derived form minus its last root
  // letter + ا (اقتضا، تقاضا، ادعا، معما، القا) — that ا is the root's long A, not tanvin
  // (a hamza-initial bare فَعل noun wins over the 4-letter افعا shape: اصلا، اقلا، ارثا)
  const hamzaNoun = w.length === 4 && w[0] === 'ا' && ARABIC.test(s) && !VOWEL_LETTER.test(s.slice(1)) && !s.endsWith('ر');
  if (!hamzaNoun && DEFECTIVE.some((f) => fitsConsonants(w, f))) return;
  // ta marbuta + tanvin: …ةً
  if (s.endsWith('ت') && s.length >= 4) return arabicBase(s.slice(0, -1)) ? 'ta marbuta …ةً' : undefined;
  const arabic = ARABIC.test(s);
  for (const p of SHAPES) {
    if (!fits(s, p.form)) continue;
    if (!SLOTS.includes(p.form[0])) {
      // derived forms (م، ت، ا، است، مست … + root) — but a 3-letter fit like ادع/اعض is the defective
      // masdar ادعا/اعضا (root ending in a weak letter), not stem + tanvin
      // 4-letter ones need Arabic evidence: an Arabic-only letter or a geminate end (مجدد، مکرر)
      if (p.form.length >= 5 || (p.form.length === 4 && (arabic || s[2] === s[3]))) return `pattern ${p.name}`;
      continue;
    }
    if (p.form === 'فعل') {
      // bare فَعل: three consonants with an Arabic-only letter; …را is the فعلاء type (صحرا، فقرا)
      if (!VOWEL_LETTER.test(s.slice(1)) && arabic && !s.endsWith('ر')) return 'pattern فَعل';
      continue;
    }
    if (p.form === 'فول') { if (arabic) return 'pattern فَول'; continue; }
    if (arabic || s[0] === 'ا') return `pattern ${p.name}`;
  }
  return;
}

/** Extra label constraints the tanvin reading implies: ta marbuta → …at-an; bare فَعل → CaCC-an. */
export function tanvinShape(w: string): { at: number; test: (l: string) => boolean }[] {
  const n = w.length, why = tanvinReason(w) ?? '';
  const noVowel = (l: string) => !/[aeoiuA]/.test(l);
  if (why.startsWith('ta marbuta')) {
    const out = [{ at: n - 3, test: (l: string) => /^[^aeoiuA]a$/.test(l) }, { at: n - 2, test: (l: string) => l === 't' }];
    // فَعلة / فُعلة base (نسبت، عمدت): the middle radical is unvowelled
    if (n === 5 && !VOWEL_LETTER.test(w.slice(1, 3))) out.push({ at: 1, test: noVowel });
    // فَعالة adverbs (صراحتاً، سلامتاً): tanvin readings take fatha on the first radical
    if (n === 6 && w[2] === 'ا' && !VOWEL_LETTER.test(w[1])) out.push({ at: 0, test: (l: string) => /a$/.test(l) });
    return out;
  }
  if (why === 'pattern فَعل') return [{ at: 1, test: noVowel }, { at: 2, test: noVowel }];
  return [];
}

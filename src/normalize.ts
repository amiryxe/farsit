import { ZWNJ } from './alphabet';

/** Arabic / presentation variants → canonical Persian letters. */
const LETTER_MAP: Readonly<Record<string, string>> = {
  'ي': 'ی', 'ى': 'ی', 'ے': 'ی', 'ك': 'ک', 'ۀ': 'ه', 'ة': 'ه', 'ە': 'ه',
  'أ': 'ا', 'إ': 'ا', 'ٱ': 'ا', 'ؤ': 'و', 'ٔ': '', 'ـ': '',
  '٫': '.', '٬': ',', '،': ',', '؛': ';', '؟': '?', '«': '"', '»': '"',
  '\u200d': '', '\u200f': '', '\u200e': '', '\u00a0': ' ',
};

/** Harakat we understand. Anything else in U+064B..U+065F is dropped. */
export const DIACRITIC = {
  FATHA: '\u064e', KASRA: '\u0650', DAMMA: '\u064f', SUKUN: '\u0652', SHADDA: '\u0651',
  FATHATAN: '\u064b', KASRATAN: '\u064d', DAMMATAN: '\u064c', SUPERSCRIPT_ALEF: '\u0670',
} as const;

const KEEP_DIACRITICS = new Set<string>(Object.values(DIACRITIC));

/** Normalise text: unify letters, convert digits to ASCII, clean ZWNJ, keep useful harakat. */
export function normalize(input: string): string {
  let out = '';
  for (const ch of input.normalize('NFC')) {
    const code = ch.charCodeAt(0);
    if (code >= 0x06f0 && code <= 0x06f9) out += String.fromCharCode(code - 0x06f0 + 48);
    else if (code >= 0x0660 && code <= 0x0669) out += String.fromCharCode(code - 0x0660 + 48);
    else if (code >= 0x064b && code <= 0x065f) { if (KEEP_DIACRITICS.has(ch)) out += ch; }
    else if (ch === DIACRITIC.SUPERSCRIPT_ALEF) out += ch;
    else if (ch in LETTER_MAP) out += LETTER_MAP[ch];
    else out += ch;
  }
  // collapse repeated ZWNJ, drop ZWNJ next to spaces or at word edges
  return out.replace(/\u200c{2,}/g, ZWNJ).replace(/(^|\s)\u200c+|\u200c+(?=\s|$)/g, '$1');
}

/** Split a normalised word into bare letters and per-letter diacritic marks. */
export function splitDiacritics(word: string): { letters: string; marks: string[] } {
  let letters = '';
  const marks: string[] = [];
  for (const ch of word) {
    if (KEEP_DIACRITICS.has(ch)) {
      if (letters.length) marks[letters.length - 1] = (marks[letters.length - 1] ?? '') + ch;
    } else {
      letters += ch;
      marks.push('');
    }
  }
  return { letters, marks };
}

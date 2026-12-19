import { DIACRITIC as D } from './normalize';
import { addConstraint, type Constraints } from './constraints';

const VOWEL_END = /[aeo]$/;

/** Harakat written by the author are the strongest evidence there is: turn them into constraints. */
export function diacriticConstraints(letters: string, marks: string[], cs: Constraints): void {
  const longVowel = longVowelLetters(letters, marks);
  for (let i = 0; i < letters.length; i++) {
    const m = marks[i];
    if (!m) continue;
    const add = (note: string, test: (l: string) => boolean) => addConstraint(cs, i, { source: 'diacritic', note, test });
    if (m.includes(D.FATHA) && !longVowel[i]) add('fatha → a', (l) => l.endsWith('a'));
    if (m.includes(D.KASRA) && !longVowel[i]) add('kasra → e', (l) => l.endsWith('e'));
    if (m.includes(D.DAMMA) && !longVowel[i]) add('damma → o', (l) => l.endsWith('o'));
    if (m.includes(D.SUKUN)) add('sukun → no vowel', (l) => !VOWEL_END.test(l));
    if (m.includes(D.SHADDA)) add('tashdid → double', (l) => l.length > 1 && l[0] === l[1]);
    if (m.includes(D.FATHATAN) && letters[i] === 'ا') {
      add('tanvin → an', (l) => l === 'an');
      // the consonant carrying tanvin takes no extra vowel: حتماً = hatm-an
      if (i > 0) addConstraint(cs, i - 1, { source: 'diacritic', note: 'before tanvin → no vowel', test: (l) => !VOWEL_END.test(l) });
      // a bare triliteral before tanvin is the adverbial pattern فَعْلاً: حتماً hatman, فوراً fowran, قبلاً ghablan
      if (i === 3 && !marks[0] && !marks[1]) {
        addConstraint(cs, 0, { source: 'diacritic', note: 'فَعْلاً pattern → a', test: (l) => l.endsWith('a') });
        addConstraint(cs, 1, { source: 'diacritic', note: 'فَعْلاً pattern → no vowel', test: (l) => !VOWEL_END.test(l) });
      }
    }
    if (m.includes(D.SUPERSCRIPT_ALEF)) add('alef-e kutah → a', (l) => /a$/.test(l));
  }
  // the haraka is written on the consonant, but the vowel is the following ا / و / ی
  longVowel.forEach((nx, i) => {
    if (!nx) return;
    const vowel = nx === 'ا' ? (l: string) => l === 'A' : nx === 'ی' ? (l: string) => l === 'i' : (l: string) => l === 'u' || l === 'o';
    addConstraint(cs, i, { source: 'diacritic', note: 'haraka before ' + nx + ' → no vowel, it is on ' + nx, test: (l) => !VOWEL_END.test(l) });
    addConstraint(cs, i + 1, { source: 'diacritic', note: nx + ' after haraka → long vowel', test: vowel });
  });
}

const SHORT = [D.FATHA, D.KASRA, D.DAMMA];
const hasShort = (m: string) => SHORT.some((d) => m.includes(d));

/**
 * A haraka before an unmarked ا / و / ی: when that letter is the long vowel written after the
 * haraka, the vowel is on the letter, not on the consonant, so the consonant carries none:
 *   مَاشین  م|A   (not ma|A → maashin)      شِیر  ش|i   (not she|y → sheyr)
 *   نُور    ن|u   خُود  خ|o                 (not no|v → novr, xo|u → khoud)
 * The letter is NOT the long vowel when it is a consonant instead:
 *   - it carries a haraka or tashdid itself (سِیَاه، قُوَّت، هَوَا),
 *   - و / ی is followed by ا / آ (a vowel letter cannot precede another vowel: سِیاه، دِوان، هُوا),
 *   - و / ی starts the syllable after a long vowel (پِیانو، ویدیو), or
 *   - ی follows a damma, which it never lengthens (سُیس → Swiss).
 * Only labels that occur in the training data are allowed, so no filter can become impossible.
 */
function longVowelLetters(letters: string, marks: string[]): (string | undefined)[] {
  const out: (string | undefined)[] = [];
  for (let i = 0; i + 1 < letters.length; i++) {
    const m = marks[i] ?? '', nx = letters[i + 1], mn = marks[i + 1] ?? '';
    if (!hasShort(m) || m.includes(D.SHADDA) || m.includes(D.SUKUN)) continue;
    if (nx !== 'ا' && nx !== 'و' && nx !== 'ی') continue;
    if (hasShort(mn) || /[ًّْ]/.test(mn)) continue;
    const after = letters[i + 2];
    if (nx !== 'ا' && (after === 'ا' || after === 'آ')) continue;
    if (nx !== 'ا' && i > 0 && 'اآوی'.includes(letters[i - 1])) continue;
    if (nx === 'ی' && m.includes(D.DAMMA)) continue;
    // و / ی with a haraka before alef is the consonant v/y carrying that vowel (سیاه siyāh, هوا havā)
    if (nx === 'ا' && (letters[i] === 'و' || letters[i] === 'ی')) continue;
    out[i] = nx;
  }
  return out;
}

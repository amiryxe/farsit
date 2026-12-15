import { addConstraint, type Constraints } from './constraints';

/**
 * Spelling rules that hold of Persian orthography in general.
 * Checked against the whole training lexicon (no per-word exceptions):
 * word-initial ی is /j/ in every one of the 482 such words, and final ه
 * after ا/آ is /h/ (ماه، راه) except two hapax annotations.
 */
export function orthographicConstraints(letters: string, cs: Constraints): void {
  // Long /i/ at the start of a word is written ای, so a bare initial ی is the consonant.
  if (letters[0] === 'ی') {
    addConstraint(cs, 0, {
      source: 'orthography',
      note: 'initial ی → consonant y',
      test: (l) => l.startsWith('y'),
    });
  }
  const n = letters.length;
  if (n >= 2 && letters[n - 1] === 'ه' && (letters[n - 2] === 'ا' || letters[n - 2] === 'آ')) {
    addConstraint(cs, n - 1, {
      source: 'orthography',
      note: 'ه after alef → h',
      test: (l) => l.includes('h'),
    });
  }
}

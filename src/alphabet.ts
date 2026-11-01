/**
 * Persian orthography ↔ internal phoneme alphabet.
 *
 * Internal phonemes (one ASCII char each, borrowed from Persian G2P datasets):
 *   vowels   a e o (short)  A i u (long)
 *   S=ش  C=چ  Z=ژ  x=خ  q=ق/غ  ?=glottal stop (ع/ء/initial ا)
 * Every other phoneme is the plain Latin letter.
 */

/** Letters that may carry a phoneme. ZWNJ (\u200c) is a silent in-word boundary. */
export const ZWNJ = '\u200c';

/** Fixed consonant value of each consonant letter. */
export const CONSONANT: Readonly<Record<string, string>> = {
  'ب': 'b', 'پ': 'p', 'ت': 't', 'ث': 's', 'ج': 'j', 'چ': 'C', 'ح': 'h', 'خ': 'x',
  'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z', 'ژ': 'Z', 'س': 's', 'ش': 'S', 'ص': 's',
  'ض': 'z', 'ط': 't', 'ظ': 'z', 'غ': 'q', 'ف': 'f', 'ق': 'q', 'ک': 'k', 'گ': 'g',
  'ل': 'l', 'م': 'm', 'ن': 'n',
};

/**
 * Every way a letter can be realised (before the optional short vowel that may follow it).
 * Order = preference used by the aligner when several alignments are possible.
 */
export const REALIZATIONS: Readonly<Record<string, readonly string[]>> = {
  ...Object.fromEntries(Object.entries(CONSONANT).map(([k, v]) => [k, [v]])),
  'ا': ['A', '?', '', 'an'],
  'آ': ['?A', 'A'],
  'و': ['v', 'u', 'o', ''],
  'ه': ['h', 'e', ''],
  'ی': ['i', 'y', 'iy', 'iyy', 'A'],
  'ع': ['?', ''],
  'ئ': ['?', 'y', ''],
  'ء': ['?', ''],
  [ZWNJ]: [''],
};

export const SHORT_VOWELS = ['', 'a', 'e', 'o'] as const;

export const isPersianLetter = (ch: string): boolean => ch in REALIZATIONS;

import { DIACRITIC as D } from './normalize';
import { addConstraint, type Constraints } from './constraints';

const VOWEL_END = /[aeo]$/;

/** Harakat written by the author are the strongest evidence there is: turn them into constraints. */
export function diacriticConstraints(letters: string, marks: string[], cs: Constraints): void {
  for (let i = 0; i < letters.length; i++) {
    const m = marks[i];
    if (!m) continue;
    const add = (note: string, test: (l: string) => boolean) => addConstraint(cs, i, { source: 'diacritic', note, test });
    if (m.includes(D.FATHA)) add('fatha → a', (l) => l.endsWith('a'));
    if (m.includes(D.KASRA)) add('kasra → e', (l) => l.endsWith('e'));
    if (m.includes(D.DAMMA)) add('damma → o', (l) => l.endsWith('o'));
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
}

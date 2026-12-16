import { readFileSync } from 'node:fs';
import { normalize } from '../src/normalize';
import { isPersianLetter } from '../src/alphabet';
import { align } from './align';
import { cleanLabels, type CleanStats } from './clean';

export interface Entry { word: string; phon: string; labels: string[]; count: number; share: number }

const STEM_SUFFIX = /(هایی|های|ها|ترین|تر|یان|ان|ات|ی|ه|م|ت|ش|یم|ید|ند|مان|تان|شان)$/;

/** Group key used for the train/dev/test split so inflections of a stem never straddle splits. */
export function stemKey(word: string): string {
  let w = word.split('\u200c')[0];
  w = w.replace(/^(نمی|می)/, '') || w;
  const s = w.replace(STEM_SUFFIX, '');
  return s.length >= 3 ? s : w;
}

/** FNV-1a → [0,1). Deterministic split without randomness. */
export function hash01(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0) / 2 ** 32;
}

export type Split = 'train' | 'dev' | 'test';
export const splitOf = (word: string): Split => {
  const x = hash01(stemKey(word));
  return x < 0.08 ? 'test' : x < 0.16 ? 'dev' : 'train';
};

export const cleanStats: CleanStats = { ezafe: 0, ye: 0, shh: 0, garbage: 0 };
/** `clean` (default on; CLEAN=0 turns it off) applies tools/clean.ts to the aligned labels. */
export function loadLexicon(path = 'data/lexicon.tsv', minShare = 0.6, clean = process.env.CLEAN !== '0'): Entry[] {
  const out: Entry[] = [];
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line) continue;
    const [raw, rawPhon, c, sh] = line.split('\t');
    const word = normalize(raw);
    const share = +sh;
    if (share < minShare || ![...word].every(isPersianLetter)) continue;
    const phon = /[عءئ]$/.test(word) ? rawPhon : rawPhon.replace(/\?+$/, '');
    const raw0 = align(word, phon);
    const labels = raw0 && clean ? cleanLabels(word, raw0, cleanStats) : raw0;
    if (labels) out.push({ word, phon: clean ? labels.join('') : phon, labels, count: +c, share });
  }
  return out;
}

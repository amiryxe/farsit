/**
 * farsit — Persian → Finglish transliteration and URL slugs.
 * Offline, deterministic, zero dependencies.
 *
 *   transliterate('استقامت')        // "esteghamat"
 *   slugify('سفر به اصفهان ۱۴۰۳')   // "safar-be-esfahan-1403"
 */
import { Core, tokenize, type Layers, type WordTrace } from './core';
import { DATA } from './generated/data';
import { normalize } from './normalize';
import type { RenderOptions } from './render';

export type { Layers, WordTrace } from './core';
export { normalize } from './normalize';
export { WAZNS } from './wazn';

export interface TransliterateOptions extends RenderOptions {
  /** Switch individual layers off (all on by default). */
  layers?: Layers;
  /** Viterbi beam width (default 8). Higher = slightly more accurate, slower. */
  beam?: number;
  /** Phrase-level ezafe: a word ending in the glide ی (‌های، درختای، دانشجوی، خانه‌ی) followed by another
   * content word in the same phrase gets the ezafe vowel (haye ziba). Default true. Single words are unaffected. */
  ezafe?: boolean;
}

export interface SlugifyOptions extends TransliterateOptions {
  /** Default "-". */
  separator?: string;
  /** Default true. */
  lowercase?: boolean;
  /** Cut at a word boundary so the slug is at most this long. */
  maxLength?: number;
  /** Keep digits (Persian/Arabic digits become ASCII). Default true. */
  keepDigits?: boolean;
}

let core: Core | undefined;
const getCore = () => (core ??= new Core(DATA));

/**
 * Memo for the default configuration — real text repeats words a lot. Two generations: when the
 * young map fills, it becomes the old one; hits in the old map are promoted, so hot words survive.
 */
let young = new Map<string, string>(), old = new Map<string, string>();
const GEN_MAX = 8192;

function word(w: string, opt: TransliterateOptions): string {
  const plain = !opt.layers && !opt.beam && !opt.longU;
  if (!plain) return getCore().word(w, opt.layers, opt, opt.beam).output;
  let out = young.get(w);
  if (out !== undefined) return out;
  out = old.get(w) ?? getCore().word(w).output;
  if (young.size >= GEN_MAX) { old = young; young = new Map(); }
  young.set(w, out);
  return out;
}

// ezafe never links into conjunctions, prepositions, particles or the copula (pronouns/determiners do take it)
const NO_EZAFE_NEXT = new Set(['و', 'یا', 'اما', 'ولی', 'اگر', 'چون', 'تا', 'که', 'از', 'به', 'با', 'در', 'بر', 'برای', 'را', 'هم', 'نه', 'چه', 'است', 'هست', 'نیست', 'بود', 'شد', 'باشد', 'شود', 'می', 'نمی']);
/** structural verb shape: می‌/نمی‌ prefix, or a perfect participle + personal ending (رفته‌اند) */
const verbLike = (w: string) => /^ن?می\u200c?/.test(w) && w.length > 3 || /ه\u200c(?:ا[ن]?د|ام|ای|ایم|اید|است)$/.test(w);
/** glide ی: stem ending in ا / و / ه (incl. ‌های, ‌ی after silent h) + ی */
const glide = (w: string) => w.length >= 2 && w.endsWith('ی') && /[اوه\u200c]$/.test(w.slice(0, -1).replace(/(ه)\u200c$/, '$1'));
const ezafeOk = (w: string, next: string | undefined, out: string) =>
  next !== undefined && glide(w) && /[aoue]y$/.test(out) && !NO_EZAFE_NEXT.has(next) && !verbLike(next);

/** index of the next Persian token if only spaces / ZWNJ separate it from token i */
function nextWord(toks: { text: string; persian: boolean }[], i: number): string | undefined {
  for (let j = i + 1; j < toks.length; j++) {
    if (toks[j].persian) return toks[j].text;
    if (!/^[\s\u200c]*$/.test(toks[j].text)) return undefined;
  }
  return undefined;
}

/**
 * Slug-only spelling, applied to Persian words (never to Latin pass-through text). Two general rules for
 * how Iranian URLs conventionally write glide + vowel, expressed on the sound pattern, not on words:
 *   ayi -> ai   (a vowel never needs a glide before i:  payiz -> paiz, sayer, zibayi -> zibai)
 *   word-final eyn -> ein   (diphthong + n as the common "ein" ending: hoseyn -> hosein, beyn -> bein)
 * transliterate() keeps the phonetic spelling.
 */
const slugWord = (w: string) => w.replace(/ayi/g, 'ai').replace(/eyn(?![a-z])/g, 'ein');

/** Transliterate Persian text to Finglish. Non-Persian characters pass through (digits become ASCII). */
export function transliterate(text: string, opt: TransliterateOptions = {}): string {
  return render_(text, opt, false);
}

function render_(text: string, opt: TransliterateOptions, slug: boolean): string {
  let out = '';
  const toks = tokenize(text);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (!t.persian) { out += t.text; continue; }
    const w = word(t.text, opt);
    const o = slug ? slugWord(w) : w;
    out += opt.ezafe !== false && ezafeOk(t.text, nextWord(toks, i), w) ? o + 'e' : o;
  }
  return out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Build a URL slug from Persian (or mixed) text. */
export function slugify(text: string, opt: SlugifyOptions = {}): string {
  const { separator = '-', lowercase = true, maxLength, keepDigits = true } = opt;
  let s = render_(text, opt, true).normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  if (lowercase) s = s.toLowerCase();
  s = s.replace(keepDigits ? /[^A-Za-z0-9]+/g : /[^A-Za-z]+/g, ' ').trim().replace(/ +/g, separator);
  if (maxLength !== undefined && s.length > maxLength) {
    const cut = s.slice(0, maxLength + separator.length);
    const at = separator ? cut.lastIndexOf(separator) : -1;
    s = (at > 0 && at <= maxLength ? cut.slice(0, at) : s.slice(0, maxLength))
      .replace(new RegExp(`(${escape(separator) || '$^'})+$`), '');
  }
  return s;
}

export interface Explanation {
  input: string;
  normalized: string;
  output: string;
  tokens: ({ text: string; persian: false } | ({ persian: true; ezafe?: boolean } & WordTrace))[];
}

/** Like `transliterate`, but returns every decision each layer made — for debugging and the demo. */
export function explain(text: string, opt: TransliterateOptions = {}): Explanation {
  const toks = tokenize(text);
  const tokens: Explanation['tokens'] = toks.map((t, i) => {
    if (!t.persian) return { text: t.text, persian: false as const };
    const tr = getCore().word(t.text, opt.layers, opt, opt.beam);
    return opt.ezafe !== false && ezafeOk(t.text, nextWord(toks, i), tr.output)
      ? { persian: true as const, ...tr, output: tr.output + 'e', ezafe: true } : { persian: true as const, ...tr };
  });
  return {
    input: text,
    normalized: normalize(text),
    output: tokens.map((t) => (t.persian ? t.output : t.text)).join(''),
    tokens,
  };
}

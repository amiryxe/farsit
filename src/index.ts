/**
 * persian-slug — Persian → Finglish transliteration and URL slugs.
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

/** Small memo for the default configuration — real text repeats words a lot. */
const cache = new Map<string, string>();
const CACHE_MAX = 10_000;

function word(w: string, opt: TransliterateOptions): string {
  const plain = !opt.layers && !opt.beam && !opt.longU;
  if (plain) {
    const hit = cache.get(w);
    if (hit !== undefined) return hit;
  }
  const out = getCore().word(w, opt.layers, opt, opt.beam).output;
  if (plain) {
    if (cache.size >= CACHE_MAX) cache.clear();
    cache.set(w, out);
  }
  return out;
}

/** Transliterate Persian text to Finglish. Non-Persian characters pass through (digits become ASCII). */
export function transliterate(text: string, opt: TransliterateOptions = {}): string {
  let out = '';
  for (const t of tokenize(text)) out += t.persian ? word(t.text, opt) : t.text;
  return out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Build a URL slug from Persian (or mixed) text. */
export function slugify(text: string, opt: SlugifyOptions = {}): string {
  const { separator = '-', lowercase = true, maxLength, keepDigits = true } = opt;
  let s = transliterate(text, opt).normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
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
  tokens: ({ text: string; persian: false } | ({ persian: true } & WordTrace))[];
}

/** Like `transliterate`, but returns every decision each layer made — for debugging and the demo. */
export function explain(text: string, opt: TransliterateOptions = {}): Explanation {
  const tokens: Explanation['tokens'] = tokenize(text).map((t) =>
    t.persian ? { persian: true as const, ...getCore().word(t.text, opt.layers, opt, opt.beam) } : { text: t.text, persian: false as const },
  );
  return {
    input: text,
    normalized: normalize(text),
    output: tokens.map((t) => (t.persian ? t.output : t.text)).join(''),
    tokens,
  };
}

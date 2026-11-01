/**
 * Internal phonemes → Finglish.
 *
 * Conventions (common Iranian web usage, never "x"):
 *   خ kh · ش sh · چ ch · ژ zh · ق/غ gh · آ/ا (long) a · ع/ء dropped · short vowels a e o
 */
export interface RenderOptions {
  /** How to spell long /u/: "u" (default, e.g. "nur") or "oo" ("noor"). */
  longU?: 'u' | 'oo';
}

const DIGRAPH: Readonly<Record<string, string>> = { S: 'sh', C: 'ch', Z: 'zh', x: 'kh', q: 'gh', A: 'a', '?': '' };

export function render(phon: string, opt: RenderOptions = {}): string {
  const u = opt.longU === 'oo' ? 'oo' : 'u';
  let out = '';
  for (let i = 0; i < phon.length; i++) {
    const p = phon[i];
    // a geminated digraph is written once: "sh", not "shsh"
    if (p === phon[i + 1] && p in DIGRAPH && p !== 'A' && p !== '?') continue;
    out += p === 'u' ? u : DIGRAPH[p] ?? p;
  }
  return out;
}

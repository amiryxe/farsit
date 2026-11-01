# parsislug

> تبدیل متن فارسی به فینگلیش و اسلاگ URL، کاملاً آفلاین و الگوریتمی: بدون هوش مصنوعی، بدون اینترنت و بدون فهرست لغات. خروجی هرگز `x` ندارد (خ=kh، ش=sh، چ=ch، ژ=zh، ق/غ=gh).

Fast, offline, algorithmic **Persian → Finglish** transliteration and **URL slugs**. Zero runtime dependencies, ESM + CJS, fully typed, ~147 KB gzip including the model.

```ts
import { transliterate, slugify, explain } from 'parsislug';

transliterate('استقامت در اصفهان');   // "esteghamat dar esfahan"
slugify('آموزش برنامه‌نویسی ۱۴۰۳');    // "amuzesh-barnamenevisi-1403"
transliterate('پارچه های زیبا');       // "parche haye ziba"   (phrase ezafe)
transliterate('نسبتا');                // "nesbatan"            (implicit tanvin)
explain('استقامت');                    // per-letter trace of every decision
```

## Install

```sh
npm install parsislug
```

## API

### `transliterate(text, options?) → string`
| option | default | |
|---|---|---|
| `ezafe` | `true` | Add the ezafe vowel to a word ending in the glide ی (‌های، درختای، خانه‌ی) when another content word follows in the same phrase: `پارچه‌های زیبا` → `parchehaye ziba`. It is skipped at the end of a phrase, before punctuation, conjunctions, prepositions or the copula, and before verb-shaped words. |
| `longU` | `'u'` | `'oo'` spells long /u/ as `oo` (`noor`). |
| `layers` | all on | `{ diacritics, morphology, wazn }`: switch individual layers off. |
| `beam` | `8` | Viterbi beam width. |

### `slugify(text, options?) → string`
Takes all the options above, plus `separator` (`'-'`), `lowercase` (`true`), `maxLength` (cuts at a word boundary) and `keepDigits` (`true`; Persian and Arabic digits become ASCII).

### `explain(text, options?) → Explanation`
Returns the normalised input, the output, and for each token its segments, the wazn match, tanvin and ezafe flags, and the per-letter labels with the constraints that produced them.

Also exported: `normalize` (Arabic → Persian letters, digits, ZWNJ cleanup) and `WAZNS`.

## How it works

1. **Normalisation**: unify Arabic/Persian letters, digits and ZWNJ.
2. **Diacritics**: any harakat present become hard constraints.
3. **Morphology**: an affix table learned from the training data splits ZWNJ compounds (‌ها، می‌، ‌ترین …).
4. **Wazn**: Arabic morphological templates (تفعیل، مفعول، افتعال …). Each pattern ships only if it helped on the dev split, with its own score margin and a confidence gate.
5. **Tanvin**: a structural rule for a word ending in bare ا (نسبتا nesbatan, صراحتا sarahatan).
6. **Model**: a compact graphone 4-gram trie LM plus a letter-context model, decoded with a Viterbi beam.
7. **Phrase ezafe**, then rendering to Finglish.

The only fixed pronunciations are 30 closed-class function words (`src/function-words.ts`: و، از، به، که …). There are no lists of names, places or content words. The model is trained on the HomoRich G2P corpus (CC0-1.0).

## Results

Measured on a held-out test split of 4,367 words whose stems never appear in training:

| | |
|---|---|
| exact match (cleaned refs) | **67.6 %** · 72.5 % frequency-weighted |
| exact match (raw HomoRich refs) | 59.2 % · 65.3 % weighted |
| hand-written slug cases | 99 / 110 |
| speed (Node, Apple Silicon) | ~20 µs per unique word (~49k words/s); ~110–125k words/s on running text |
| load | import ~2 ms, first call ~16–17 ms |
| size | 147 KB gzip / 129 KB brotli (whole library + model) |

See [bench/RESULTS.md](bench/RESULTS.md) for the full numbers, the ablations and a head-to-head against other npm packages.

## Development

`npm test` · `npm run build` · `npm run size` (150 KB gzip budget) · `npm run eval` · `npm run bench` · `npm run train` · `npm run demo` (http://localhost:5180) · `npx tsx tools/regress.ts` (diffs every output against `bench/baseline.json`)

## License

MIT

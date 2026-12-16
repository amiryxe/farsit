<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/amiryxe/farsit/main/assets/logo-dark.svg">
    <img src="https://raw.githubusercontent.com/amiryxe/farsit/main/assets/logo.svg" alt="farsit" width="300">
  </picture>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/farsit"><img src="https://img.shields.io/npm/v/farsit?color=0f766e" alt="npm version"></a>
  <a href="https://bundlephobia.com/package/farsit"><img src="https://img.shields.io/bundlephobia/minzip/farsit?color=0f766e&label=gzip" alt="gzip size"></a>
  <a href="https://github.com/amiryxe/farsit/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/farsit?color=0f766e" alt="license"></a>
  <img src="https://img.shields.io/badge/dependencies-0-0f766e" alt="zero dependencies">
</p>

<p align="center"><a href="https://amiryxe.github.io/farsit/"><b>Live demo →</b></a></p>

**Accurate Persian → Finglish transliteration. No AI, no dictionary, zero deps. Slugs included.**

> موتور دقیق تبدیل متن فارسی به فینگلیش (حروف لاتین)؛ بدون هوش مصنوعی، بدون فرهنگ لغت و بدون وابستگی. اسلاگ URL هم دارد. کاملاً آفلاین و الگوریتمی؛ خروجی هرگز `x` ندارد (خ=kh، ش=sh، چ=ch، ژ=zh، ق/غ=gh).

`farsit` reads Persian the way people pronounce it, filling in the short vowels Persian script leaves out, and writes it in everyday Finglish. Runs offline in the browser or Node: ESM + CJS, fully typed, ~147 KB gzip including the model.

```ts
import { transliterate, slugify, explain } from 'farsit';

transliterate('استقامت در اصفهان');   // "esteghamat dar esfahan"
slugify('آموزش برنامه‌نویسی ۱۴۰۳');    // "amuzesh-barnamenevisi-1403"
transliterate('پارچه های زیبا');       // "parche haye ziba"   (phrase ezafe)
transliterate('نسبتا');                // "nesbatan"            (implicit tanvin)
explain('استقامت');                    // per-letter trace of every decision
```

## Use cases

- **URL slugs** for Persian titles (`slugify`)
- **Usernames and email addresses** from Persian names
- **Latin filenames** for uploads and exports
- **Latin-only form fields and tickets** (banking, travel, legacy systems)
- **Search matching** for users who type in Finglish
- **Pronunciation hints** for learners and TTS (`explain` shows every decision)

## Install

```sh
npm install farsit   # or: pnpm add farsit · yarn add farsit
```

```ts
import { transliterate, slugify, explain } from 'farsit';        // ESM
const { transliterate, slugify, explain } = require('farsit');  // CommonJS
```

Types are included and work with `moduleResolution` `bundler`, `node16` and `nodenext`. No Node-specific APIs, so it runs in browsers, Node, and edge/worker runtimes, fully offline.

## API

### `transliterate(text, options?) → string`
| option | default | |
|---|---|---|
| `ezafe` | `true` | Add the ezafe vowel to a word ending in the glide ی (‌های، درختای، خانه‌ی) when another content word follows in the same phrase: `پارچه‌های زیبا` → `parchehaye ziba`. It is skipped at the end of a phrase, before punctuation, conjunctions, prepositions or the copula, and before verb-shaped words. |
| `longU` | `'u'` | `'oo'` spells long /u/ as `oo` (`noor`). |
| `layers` | all on | `{ diacritics, morphology, wazn }`: switch individual layers off. |
| `beam` | `8` | Viterbi beam width. |

### `slugify(text, options?) → string`
Takes all the options above, plus:

| option | default | |
|---|---|---|
| `separator` | `'-'` | Word separator. |
| `lowercase` | `true` | Lowercase Latin letters. |
| `maxLength` | none | Maximum length; cuts at a word boundary. |
| `keepDigits` | `true` | Keep digits (Persian and Arabic digits become ASCII). |

```ts
slugify('سفر به اصفهان ۱۴۰۳', { separator: '_' });   // "safar_be_esfahan_1403"
slugify('سفر به اصفهان ۱۴۰۳', { keepDigits: false }); // "safar-be-esfahan"
slugify('آموزش برنامه‌نویسی با تایپ‌اسکریپت', { maxLength: 25 }); // "amuzesh-barnamenevisi-ba"
slugify('نور خورشید', { longU: 'oo' });               // "noor-khorshid"
```

Slugs follow two general spelling conventions on top of `transliterate` (which stays phonetic): `ayi` is written `ai` and a word-final `eyn` is written `ein` (`پاییز` → `paiz`, `حسین` → `hosein`; `transliterate` gives `payiz`, `hoseyn`). These are sound-pattern rules, not word lists.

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

The only fixed pronunciations are 30 closed-class function words (`src/function-words.ts`: و، از، به، که …). That list must not grow. There is no dictionary, gazetteer, or exception list of names, places, or content words — not in the decoder and not in the model. Accuracy comes from general rules and the statistical model trained on the HomoRich G2P corpus (CC0-1.0). See [AGENTS.md](AGENTS.md).

## Results

Measured on a held-out test split of 4,367 words whose stems never appear in training:

| | |
|---|---|
| exact match (cleaned refs) | **67.7 %** · 72.7 % frequency-weighted |
| exact match (raw HomoRich refs) | 59.3 % · 65.5 % weighted |
| hand-written slug cases | 101 / 110 |
| speed (Node, Apple Silicon) | ~20 µs per unique word (~49k words/s); ~110–125k words/s on running text |
| load | import ~2 ms, first call ~16–17 ms |
| size | 146 KB gzip / 130 KB brotli (whole library + model) |

See [bench/RESULTS.md](bench/RESULTS.md) for the full numbers, the ablations and a head-to-head against other npm packages.

## Development

`npm test` · `npm run build` · `npm run size` (150 KB gzip budget) · `npm run eval` · `npm run bench` · `npm run train` · `npm run demo` (http://localhost:5180) · `npm run demo:build` (GitHub Pages build, base `/farsit/`) · `npx tsx tools/regress.ts` (diffs every output against `bench/baseline.json`)

## License

MIT

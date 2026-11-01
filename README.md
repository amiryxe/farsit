# persian-slug (working name)

Offline, algorithmic Persian → Finglish transliteration and URL slugs. Zero runtime dependencies, ESM + CJS, typed. No `x` in the output: خ=kh, ش=sh, چ=ch, ژ=zh, ق/غ=gh.

```ts
import { transliterate, slugify, explain } from 'persian-slug';
transliterate('استقامت در اصفهان'); // "esteghamat dar esfahan"
slugify('آموزش برنامه‌نویسی ۱۴۰۳');  // "amuzesh-barnamenevisi-1403"
explain('استقامت');                  // per-letter trace: which layer decided what
```

Pipeline: normalization → ZWNJ morphology (learned affix table) → Arabic wazn templates → compact graphone n-gram + letter-context model (Viterbi beam 8) → Finglish; plus a fixed table of 30 function words rendering.

Scripts: `npm test`, `npm run build`, `npm run size`, `npm run eval`, `npm run bench`, `npm run train`, `npm run demo` (port 5180).

## Benchmarks

Held-out test split (4,367 words whose stems never appear in training): **67.7 % exact**, 72.7 % frequency-weighted against the cleaned references (59.2 % / 65.3 % against the raw HomoRich references; see `tools/clean.ts`); 96/110 hand-written slug cases; ~26k unique words/s in Node; 149 KB gzip / 131 KB brotli for the whole library including the model. The only fixed pronunciations are 30 closed-class function words (`src/function-words.ts`: و، از، به، که…); no names, places or content-word lists. Full numbers, ablations and a head-to-head with other npm packages: [bench/RESULTS.md](bench/RESULTS.md).

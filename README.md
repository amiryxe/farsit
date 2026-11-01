# persian-slug (working name)

Offline, algorithmic Persian → Finglish transliteration and URL slugs. Zero runtime dependencies, ESM + CJS, typed. No `x` in the output: خ=kh, ش=sh, چ=ch, ژ=zh, ق/غ=gh.

```ts
import { transliterate, slugify, explain } from 'persian-slug';
transliterate('استقامت در اصفهان'); // "esteghamat dar esfahan"
slugify('آموزش برنامه‌نویسی ۱۴۰۳');  // "amuzesh-barnamenevisi-1403"
explain('استقامت');                  // per-letter trace: which layer decided what
```

Pipeline: normalization → ZWNJ morphology (learned affix table) → Arabic wazn templates → compact graphone n-gram + letter-context model (Viterbi beam 8) → small exception list → Finglish rendering.

Scripts: `npm test`, `npm run build`, `npm run size`, `npm run eval`, `npm run bench`, `npm run train`, `npm run demo` (port 5180).

## Benchmarks

Held-out test split (4,367 words whose stems never appear in training): **63.4 % exact** (63.3 % without the optional 447-entry exception list), 68.8 % frequency-weighted; ~31k unique words/s in Node; 99 KB gzip / 86 KB brotli for the whole library including the model. Full numbers, ablations and a head-to-head with other npm packages: [bench/RESULTS.md](bench/RESULTS.md).

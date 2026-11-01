# persian-slug (working name)

Offline, algorithmic Persian → Finglish transliteration and URL slugs. Zero runtime dependencies, ESM + CJS, typed. No `x` in the output: خ=kh, ش=sh, چ=ch, ژ=zh, ق/غ=gh.

```ts
import { transliterate, slugify, explain } from 'persian-slug';
transliterate('استقامت در اصفهان'); // "esteghamat dar esfahan"
slugify('آموزش برنامه‌نویسی ۱۴۰۳');  // "amoozesh-barnamenevisi-1403"
explain('استقامت');                  // per-letter trace: which layer decided what
```

Pipeline: normalization → ZWNJ morphology (learned affix table) → Arabic wazn templates → compact graphone n-gram + letter-context model (Viterbi beam) → small exception list → Finglish rendering.

Scripts: `npm test`, `npm run build`, `npm run size`, `npm run eval`, `npm run bench`, `npm run train`, `npm run demo` (port 5180).

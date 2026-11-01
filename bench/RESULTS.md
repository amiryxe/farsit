# persian-slug benchmark results

Generated 2026-11-01T08:57:14.211Z · Node v26.8.1 · darwin/arm64

## Accuracy (test split: 4367 words, stems never seen in training)

Exact = rendered Finglish string equals the rendered gold pronunciation. Weighted = each word weighted by log(1+corpus count).

| layers | exact % | weighted % |
|---|---|---|
| model only | 62.45 | 67.69 |
| + morphology | 62.42 | 67.69 |
| + wazn | 63.20 | 68.56 |
| + diacritics (all layers) | 63.20 | 68.56 |

Leave-one-out (all layers, one layer switched off):

| removed | exact % | Δ |
|---|---|---|
| morphology | 63.06 | -0.14 |
| wazn | 62.42 | -0.78 |
| diacritics | 63.20 | 0.00 |

Hand-written slug cases: **86/110**. Failing:

- مشهد → `mashad` (want `mashhad`)
- رشت → `resht` (want `rasht`)
- اهواز → `ahavaz` (want `ahvaz`)
- قم → `gham` (want `ghom`)
- کرج → `karj` (want `karaj`)
- همدان → `hamdan` (want `hamedan`)
- اراک → `erak` (want `arak`)
- خوزستان → `khuzstan` (want `khuzestan`)
- کردستان → `kardastan` (want `kordestan`)
- مازندران → `mazanderan` (want `mazandaran`)
- بوشهر → `bushahr` (want `bushehr`)
- سمنان → `samanan` (want `semnan`)
- مدرسه → `modarrese` (want `madrese`)
- چای → `chaye` (want `chay`)
- اطلاعات → `ettelaat` (want `etelaat`)
- سینما → `sinama` (want `sinema`)
- انگلیسی → `engelisi` (want `englisi`)
- کامپیوتر → `kampiyutar` (want `kampiyuter`)
- پاییز → `payiz` (want `paiz`)
- حسین → `hoseyn` (want `hosein`)
- مریم → `marim` (want `maryam`)
- آموزش برنامه‌نویسی پایتون → `amuzesh-barnamenevisi-payatun` (want `amuzesh-barnamenevisi-paiton`)
- خرید آنلاین → `kharid-anlayn` (want `kharid-anlain`)
- قرآن → `gharan` (want `ghoran`)

Only fixed list: 30 closed-class function words (src/function-words.ts, always on); no content words, names or places.

## Speed

| metric | value |
|---|---|
| cold (first 1000 words, fresh JIT) | 34.0 µs/word |
| warm unique words (20,000, no memo, best of 3) | 36.7 µs/word · 27,228 words/s |
| running text (200k tokens, Zipf-like, memo on) | 51,542 words/s |
| load: import dist/index.js (median of 7 fresh processes) | 1.4 ms |
| load: first call incl. model decode (median) | 13.1 ms |

## Size

| artifact | raw | gzip -9 | brotli |
|---|---|---|---|
| dist/index.js (whole library, minified) | 177.9 KB | 96.0 KB | 83.5 KB |
| model data (src/generated/data.ts) | 162.0 KB | 89.3 KB | 77.4 KB |

## Head-to-head (same 4367 test words)

Every output and every gold string go through the same normalization before comparison, so spelling conventions are not penalised:
`strict`: lowercase, a–z only, aa→a, ee→i, oo→u, ou→u, q→gh, x→kh, w→v, ei→ey. `lenient`: strict + doubled letters collapsed + final vowel+h → vowel.
Note: competitors that ship word lists (pinglish, persian-to-pinglish default lexicon, @pinooxhq) may contain test words; ours never saw these stems.

pinglish (352 KB gz) ships a large whole-word dictionary: 1158/4367 (26.52%) test words appear verbatim in its table; it scores 83.77% on those. On the other 3209 words pinglish scores **54.60%** vs persian-slug **64.85%**.

| system | strict % | lenient % | weighted strict % | µs/word | main file gz |
|---|---|---|---|---|---|
| persian-slug (this) | 63.27 | 64.16 | 68.61 | 35.1 | 96.0 KB |
| persian-to-pinglish 0.6.0 (default lexicon) | 26.59 | 27.09 | 31.82 | 40.7 | 7.2 KB |
| persian-to-pinglish 0.6.0 (no lexicon) | 26.45 | 26.95 | 31.39 | 40.6 | 7.2 KB |
| pinglish 1.0.2 | 62.33 | 63.82 | 71.04 | 14.6 | 352.5 KB |
| @pinooxhq/slug 0.2.0 toFinglish | 17.27 | 17.63 | 22.40 | 6.0 | 6.0 KB |
| f2f 0.1.0 simplef2f | 16.12 | 16.42 | 20.34 | 1.2 | 1.1 KB |

## History

| metric | e5a0561 (447 exceptions) | 9c51fc6 (447 exceptions) | now (30 function words only) |
|---|---|---|---|
| test exact | 61.90 % | 63.36 % | 63.34 % |
| test freq-weighted | 66.68 % | 68.78 % | 68.73 % |
| slug cases | 95/110 | 96/110 | 86/110 |
| warm µs/word | 72.1 | 32.0 | 33.1 |
| dist gzip / brotli | 123.5 / 107.5 KB | 99.2 / 86.2 KB | 95.5 / 83.0 KB |

The 10 slug cases lost are words the old list covered by lookup (e.g. مشهد, رشت, اهواز, قم, کرج were in it); they now come from the model alone. Two purely orthographic rules were tried on dev and rejected: "final ی after ا/و is a glide" (dev 63.46 → 57.91) and "no ezafe -e at word end" (→ 58.76) — the gold data keeps ezafe-style endings, so they hurt.

Reproduce: `npm run build && npx tsx bench/report.ts --competitors` (competitors: `cd bench/competitors && npm ci`), then re-append this section.

### Round: Arabic plurals + implicit tanvin (algorithmic, no word lists)

- **Plural stripping before wazn:** wazn matching accepts `ات / ین / ون` endings; broken-plural patterns (اَفعال، مفاعل، مفاعیل) may not take them, so اصلاحات resolves to masdar اِفعال → eslahat. Dev wazn hits 365 → 371; dev full 63.46 → 63.49 % (weighted 68.42 → 68.46). Kept.
- **Implicit tanvin:** a free "-an" decode for words ending in bare ا (dev-tuned margin: 1, +1 dev word) kept; a wazn-anchored tanvin (کامل+ا) tuned on dev came out *off* — enabling it lowers dev by 1–3 words (only 8/301 ا-final dev words are -an). So کاملا/مستقیما are still not fixed.
- Test: 63.34 → 63.43 % exact, 68.73 → 68.80 % weighted; slugs 86/110.

### Round: wazn-based implicit tanvin switched on (accepted dev cost)

- Tanvin fires when the stem without final ا matches a pattern (all patterns, plus tanvin-only فَعل/اَعل requiring an Arabic-only root letter and فول for فورا) **and** the model scores the bare stem ≥ 1.5 higher than the ا-final spelling. Fixes کاملا مستقیما فورا اصلا حتما تقریبا; آقا دنیا صحرا تنها اینجا آنجا فردا خدا ما شما را unchanged (tests added).
- Why مستفیل never matched before: matching was limited to dev-enabled patterns and مستفیل had no margin; tanvin now uses every pattern.
- Cost: dev 63.49 → 63.41 % (weighted 68.46 → 68.45); test 63.43 → 63.27 % exact, 68.80 → 68.61 % weighted. Slugs 86/110.


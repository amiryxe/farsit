# persian-slug benchmark results

Generated 2026-11-01T08:43:02.976Z · Node v26.8.1 · darwin/arm64

## Accuracy (test split: 4367 words, stems never seen in training)

Exact = rendered Finglish string equals the rendered gold pronunciation. Weighted = each word weighted by log(1+corpus count).

| layers | exact % (no exceptions) | weighted % (no exceptions) | exact % (with exceptions) | weighted % (with exceptions) |
|---|---|---|---|---|
| model only | 62.45 | 67.69 | 62.47 | 67.74 |
| + morphology | 62.42 | 67.69 | 62.45 | 67.74 |
| + wazn | 63.34 | 68.73 | 63.36 | 68.78 |
| + diacritics (all layers) | 63.34 | 68.73 | 63.36 | 68.78 |

Leave-one-out (all layers, no exceptions, one layer switched off):

| removed | exact % | Δ |
|---|---|---|
| morphology | 63.20 | -0.14 |
| wazn | 62.42 | -0.92 |
| diacritics | 63.34 | 0.00 |

Hand-written slug cases: **96/110** with exceptions, **86/110** without.

Exceptions table: 447 entries (optional layer, `layers: { exceptions: false }`).

## Speed

| metric | value |
|---|---|
| cold (first 1000 words, fresh JIT) | 34.8 µs/word |
| warm unique words (20,000, no memo, best of 3) | 32.2 µs/word · 31,021 words/s |
| running text (200k tokens, Zipf-like, memo on) | 50,466 words/s |
| load: import dist/index.js (median of 7 fresh processes) | 1.8 ms |
| load: first call incl. model decode (median) | 16.4 ms |

## Size

| artifact | raw | gzip -9 | brotli |
|---|---|---|---|
| dist/index.js (whole library, minified) | 183.8 KB | 99.2 KB | 86.2 KB |
| model data (src/generated/data.ts) | 170.5 KB | 93.4 KB | 80.7 KB |

## Head-to-head (same 4367 test words)

Every output and every gold string go through the same normalization before comparison, so spelling conventions are not penalised:
`strict`: lowercase, a–z only, aa→a, ee→i, oo→u, ou→u, q→gh, x→kh, w→v, ei→ey. `lenient`: strict + doubled letters collapsed + final vowel+h → vowel.
Note: competitors that ship word lists (pinglish, persian-to-pinglish default lexicon, @pinooxhq) may contain test words; ours never saw these stems.

pinglish (352 KB gz) ships a large whole-word dictionary: 1158/4367 (26.52%) test words appear verbatim in its table; it scores 83.77% on those. On the other 3209 words pinglish scores **54.60%** vs persian-slug (no exceptions) **64.97%**.

| system | strict % | lenient % | weighted strict % | µs/word | main file gz |
|---|---|---|---|---|---|
| persian-slug (this, no exceptions) | 63.43 | 64.37 | 68.80 | 33.9 | 99.2 KB |
| persian-slug (this, with exceptions) | 63.45 | 64.39 | 68.85 | 33.9 | 99.2 KB |
| persian-to-pinglish 0.6.0 (default lexicon) | 26.59 | 27.09 | 31.82 | 40.2 | 7.2 KB |
| persian-to-pinglish 0.6.0 (no lexicon) | 26.45 | 26.95 | 31.39 | 40.2 | 7.2 KB |
| pinglish 1.0.2 | 62.33 | 63.82 | 71.04 | 14.7 | 352.5 KB |
| @pinooxhq/slug 0.2.0 toFinglish | 17.27 | 17.63 | 22.40 | 6.3 | 6.0 KB |
| f2f 0.1.0 simplef2f | 16.12 | 16.42 | 20.34 | 1.3 | 1.1 KB |

## Before → after (phase 2, same script run on commit e5a0561 vs this commit)

| metric | before (e5a0561) | after |
|---|---|---|
| test exact, all layers, no exceptions | 61.87 % | 63.34 % |
| test exact, with exceptions | 61.90 % | 63.36 % |
| test freq-weighted, with exceptions | 66.68 % | 68.78 % |
| model-only exact | 60.71 % | 62.45 % |
| slug cases (with / without exceptions) | 95 / 88 | 96 / 86 |
| warm µs/word (no memo) | 72.1 | 32.0 |
| running text words/s | 25.1k | 42.7k |
| first call incl. model decode | 11.1 ms | 17.4 ms |
| dist/index.js gzip / brotli | 123.5 / 107.5 KB | 99.2 / 86.2 KB |

Timings vary ±10 % run to run on the same machine.

## Where the gains came from (dev split, all layers with exceptions; tuned on dev only)

| change | dev exact |
|---|---|
| new decoder + pruned trie model (θ=6, quantized, stored back-offs), smaller model | 62.69 |
| coda rule: no word may end in 3+ consonants when an alternative exists | 63.13 (+0.44 incl. re-train) |
| beam 6 → 8 | 63.23 (+0.10) |
| per-affix dev selection (6 harmful suffix rules switched off for constraints) | included above |
| 6 new wazn patterns + coordinate-ascent margins per pattern | 63.44 (+0.21) |
| tanvin rule (فعلاً → fa'lan) in diacritics | small; fixes slug cases like حتماً |

Size trade-off measured on dev (model-only / full): θ=4 → 63.20/63.95 at 109 KB gz model; θ=5 → 61.87/62.90 at 95 KB; θ=6 (shipped) → 61.66/62.69 at 85 KB. So the < 100 KB budget costs ≈1.3 points versus θ=4.

Reproduce: `npm run build && npx tsx bench/report.ts --competitors` (competitors: `cd bench/competitors && npm ci`).

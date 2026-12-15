# Working on farsit

farsit transliterates Persian to Finglish with a small statistical model and a few
general linguistic rules. It does not look words up.

## No dictionaries

Do not add a dictionary, word list, gazetteer, exception list, or per-word
pronunciation table to the library.

Allowed:

- General rules (orthography, morphology, wazn, tanvin, phonotactics) that apply
  to any word of that shape.
- The statistical model in `src/generated/data.ts`, trained from the HomoRich
  corpus by `tools/`. Improving features, decoding, or the training procedure is
  fine. The generated tables are n-gram statistics, not a list of words.
- The 30 closed-class function words in `src/function-words.ts` (و، از، به، که، …).
  That list must not grow. Do not add names, places, or content words to it.

`tools/prepare_homorich.py` and `tools/clean.ts` may use structural rules when
building training labels. Those rules must not be word lists either, and nothing
they produce may ship as a runtime lookup.

## Checks

`npm test` · `npm run typecheck` · `npm run build` · `npm run size` (150 KB gzip).
`npm run eval` and `npx tsx tools/regress.ts` compare against held-out data.
Tune on the dev split only; do not fit the test split.

# farsit benchmark results

Generated 2026-11-01T14:15:59.855Z · Node v26.8.1 · darwin/arm64

## Accuracy (test split: 4367 words, stems never seen in training)

Exact = rendered Finglish string equals the rendered gold pronunciation. Weighted = each word weighted by log(1+corpus count).

Release 1.0.3 (measured 2026-12-19). Since 1.0.2 the shipped model is trained on train + dev (affixes, wazn margins and gate are still decided on dev with the train-only model, with cross-fitted dev rows for the margins), so dev numbers are no longer held out and are not reported here.

| layers | exact % | weighted % |
|---|---|---|
| model only | 68.4 | 73.1 |
| + morphology | 68.4 | 73.1 |
| + wazn | 69.1 | 73.9 |
| + diacritics (all layers) | 69.1 | 73.9 |

Held-out test, cleaned refs: 67.67 % → 69.09 % exact, 72.72 % → 73.88 % frequency-weighted since 1.0.2.

Hand-written slug cases: **103/110** (slug-only rules ayi→ai and word-final eyn→ein fixed پاییز and حسین, transliterate() unchanged; کردستان fixed by the retrained model; انگلیسی → engelisi is the expected spelling). Failing:

- رشت → resht (want rasht)
- قم → gham (want ghom)
- همدان → hamadan (want hamedan)
- اراک → erak (want arak)
- سینما → sinama (want sinema)
- آموزش برنامه‌نویسی پایتون → amuzesh-barnamenevisi-paytun (want amuzesh-barnamenevisi-paiton)
- خرید آنلاین → kharid-anlayn (want kharid-anlain)

Diacritics: a haraka before an unmarked ا / و / ی puts the vowel on that letter (مَاشین → mashin, شِیر → shir, نُور → nur, خُود → khod, هُوم → hum).

Only fixed list: 30 closed-class function words (src/function-words.ts, always on); no content words, names or places.

## Speed

| metric | value |
|---|---|
| cold (first 1000 words, fresh JIT) | 17.6 µs/word |
| warm unique words (20,000, no memo, best of 3) | 20.2 µs/word · 49,490 words/s |
| running text (200k tokens, Zipf-like, memo on) | 108,015 words/s |
| load: import dist/index.js (median of 7 fresh processes) | 1.8 ms |
| load: first call incl. model decode (median) | 17.0 ms |

## Size

| artifact | raw | gzip -9 | brotli |
|---|---|---|---|
| dist/index.js (whole library, minified), 1.0.3 | 278.8 KB | 149.5 KB | 132.4 KB |
| model data (src/generated/data.ts) | 249.2 KB | 138.3 KB | 121.2 KB |

## Head-to-head (same 4367 test words)

Every output and every gold string go through the same normalization before comparison, so spelling conventions are not penalised:
`strict`: lowercase, a–z only, aa→a, ee→i, oo→u, ou→u, q→gh, x→kh, w→v, ei→ey. `lenient`: strict + doubled letters collapsed + final vowel+h → vowel.
Note: competitors that ship word lists (pinglish, persian-to-pinglish default lexicon, @pinooxhq) may contain test words; ours never saw these stems.

pinglish (352 KB gz) ships a large whole-word dictionary: 1158/4367 (26.52%) test words appear verbatim in its table; it scores 88.51% on those. On the other 3209 words pinglish scores **64.19%** vs farsit **68.62%**.

| system | strict % | lenient % | weighted strict % | µs/word | main file gz |
|---|---|---|---|---|---|
| farsit (this) | 67.69 | 68.63 | 72.73 | 20.6 | 146.8 KB |
| persian-to-pinglish 0.6.0 (default lexicon) | 28.42 | 28.85 | 33.49 | 41.4 | 7.2 KB |
| persian-to-pinglish 0.6.0 (no lexicon) | 28.28 | 28.72 | 33.05 | 41.4 | 7.2 KB |
| pinglish 1.0.2 | 70.64 | 71.95 | 78.08 | 14.3 | 352.5 KB |
| @pinooxhq/slug 0.2.0 toFinglish | 19.76 | 20.06 | 24.98 | 6.3 | 6.0 KB |
| f2f 0.1.0 simplef2f | 18.59 | 18.80 | 22.81 | 1.4 | 1.1 KB |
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

### Round: structural implicit tanvin (src/tanvin.ts), replaces the model-gated rule

- Gate from word structure only: ta-marbuta …تا on an Arabic-looking base; or the stem fits a pattern (derived forms ≥5 letters; 4-letter derived forms with an Arabic-only letter or geminate end; plain فَعل/فاعل/فعیل/فعال/فعول with an Arabic-only letter or hamza-initial root). Negative filters: Persian-only letters, آ-initial, vowel-letter stem end, فعلاء-type …را, defective masdars (word = derived form minus last radical + ا: تقاضا، اکتفا، اقتضا), compounds. Reading = best-scoring of (stem reading + an) and a constrained full decode.
- Tanvin eval (`npx tsx tools/tanvin-eval.ts tune|heldout`): dataset words ending in bare ا, gold = phon ends in -an, hash-split 50/50, Amir's examples excluded. Tune half 51 tanvin / 2136 not: P 47.6 %, R 58.8 %. **Held-out** 43 / 2161: **P 35.0 %, R 48.8 %**, 17/21 caught words fully exact. Main FP sources: colloquial plurals (درختا، استادا), فُعَلاء broken plurals (علما، رقبا), names.
- Dev 63.41 → 63.56 % (weighted 68.45 → 68.65); test 63.27 → 63.34 % exact, 68.61 → 68.75 % weighted. Slugs 86/110.


### Round: tanvin blocks & relaxation trial (pt94u)
Tried on the tuning half only: relaxing فاعل/فعیل/فعول, فَول and bare فَعل without an Arabic-only letter (precision 46% → 33–38% for +1 recall word each; dev −0.12 / −0.02) and a free CaCaC vowel for فَعل (dev weighted −0.09) — all rejected. Kept: فَعلة ta-marbuta stem shape (عمدتا → omdatan; dev 63.56/68.65 → 63.59/68.72), …جا place-compound block (هرجا، درجا), and a فُعَلاء broken-plural block (decoder reads CoCaCA). Test unchanged 63.34 / 68.75; size 96.6 KB gz; tanvin eval now measures the full pipeline output.

### Round: colloquial plurals (pt95u)
درختا fired the ta-marbuta branch (درخ fit bare فَعل). Fix: ta-marbuta tanvin now also needs the stem's own decode to read …a before ت (nesbat, omdat; derakht has none) → derakhta. Tried on the tuning half/dev and rejected: a model-confidence colloquial-plural block (per-letter score does not separate استادا/قفلا from مستقیما/حتما), blocking تفعیل/افتعال masdars (P −0.3, R −4), removing the hamza-noun exemption to block ادعا/اعضا/القا (R −6), and requiring an Arabic letter for ا-initial plain shapes (dev −0.03). Held-out P/R 32.1/41.9 → 31.5/39.5 (موریتا FP removed, ماهیتا TP lost); dev 63.59/68.72 → 63.62/68.73; test 63.34/68.75 → 63.36/68.78.

### Round: فَعالة tanvin vowel (pt95u follow-up)
Ta-marbuta tanvin on a 6-letter CCAC+ت+ا word constrains the first radical to fatha: صراحتا serahatan → sarahatan. Dev 63.62/68.73 unchanged.

### Round: dataset cleaning (pt97u)
Audit of data/lexicon.tsv (65,047 words): 5,141 multi-reading words below 0.6 majority share (already dropped); 1,877 consonant-final citation forms carrying an ezafe -e (بدون bedune, نرخ nerxe); 5,854 ی-final forms ending -ye (کتاب‌های ketAbhAye, نیروی niruye); ش+ه written as one S, dropping the h (مشهد maSad, مشهور maSur, روش‌های raveSAye; 285 fixable); 14 phrase-level garbage pairs. Duplicates: none (aggregated per word). ع without ? (123) is consistent with the drop-ع convention and was left alone. No other permissive source: KaamelDict is GPL, Neurai/Persian_G2P has no licence, and HomoRich is already used in full.
Rules in tools/clean.ts (training only): ezafe strip 1,578, -ye → -y 4,690, ش+ه h restore 285, garbage 1. Dev (cleaned refs) ablation: all 65.72; without ezafe 65.57, without -ye 59.71, without shh 65.44. Test: cleaned refs 65.06 / 69.54 (exact / weighted; old model on the same refs 59.1 / 64.1); raw refs 57.1 / 62.8 (old 63.3 / 68.7 — the drop is the reference convention change). Slugs 86 → 88/110. Size 96.3 KB gz, 32.2 µs/word.
- **wazn vs confident free reading**: margin grid extended (12–30) so formerly ∞-margin patterns (فعول, مفعَّل, تفعّل) get finite dev-tuned margins; مفعله third vowel may be a|e. Fixes بدون bedun, مدرسه madrese, مردم mardom, تجربه tajrobe. Dev 65.72→65.85; test (cleaned) 65.4 exact / 70.0 weighted; slug 89/110; size unchanged.
- **150 KB budget**: frequency-weighted graphone counts (1+0.25·ln(1+count)), prune 6→4, minContext 6→5, minShift 0.45→0.5; wazn margins re-tuned. Dev 65.85→68.35. Dev accuracy vs bundle size: ~98 KB 65.8 · ~119 KB 67.2 · ~139 KB 67.6 · 148.6 KB 68.35. Test (cleaned) 67.7 exact / 72.7 weighted; raw 59.2 / 65.3; slug 96/110. Warm speed 32.8→37.9 µs/word, first call 14→18 ms. Known regressions: مردم moraddam, عمدتا amdatan.

- **Wazn confidence gate + fw2/p14 model** — training counts weighted 1+2·ln(1+count), prune 14; wazn is skipped when the free decode is single-segment, confident (score/letter > −3.1, dev-tuned) and fully familiar (every graphone found at full history). Tanvin shape rule now also applies when the model reads "an" by itself. Dev 68.48 % (w 73.40). Test cleaned 67.6 / 72.5 (was 67.7 / 72.7), raw 59.2 / 65.3 (unchanged). Slug cases 99/110 (was 96). Top-400 frequent dev words 382 (was 373). 145.9 KB gz, 34.4 µs/word. Fixed: مادر کنید مردم افراد اعمال همدان کشور افزایش. Still wrong: روش rush, متن moten, رشت resht, کاملا kamela, باعث bas, برنده borrande, عمدتا amdatan, بسیاری besayyari (new).

### Round: hollow و, فعایل, initial ی (no word lists)

Rules only; the graphone model was not retrained. چون in the 30 function words is now `chon` (corpus majority). و is a root consonant except immediately after م. New dev-tuned pattern فعایل (margin 6). Word-initial ی must be the consonant y; final ه after ا/آ is h.

Dev cleaned 68.48 → 68.73 exact, 73.40 → 73.79 weighted, top-400 333 → 337. Test cleaned 67.55 → 67.67 exact, 72.55 → 72.72 weighted; raw 59.19 → 59.29 exact, 65.28 → 65.45 weighted. Slugs stay 99/110. The eleven slug misses are unchanged: the place names disagree with a frequent homograph or were never seen (رشت، قم، همدان، اراک، کردستان); سینما and پاییز and حسین already match the corpus spelling (sinama, payiz, hoseyn); انگلیسی and آنلاین and پایتون are loanword vowels the model does not beat without a per-word reading.

Fixes include نتایج natayej, تورم tavarrom, چون chon, متن matn, یدک yadak, تنویر tanvir, تکوین takvin. Collateral misses from the same rules (still a net gain): تورش tavarrosh, توخت tavakht, باوره bavere, شاتوت shatevat, یکصد yaksad, بساید basayed.

- **Final cleanup + performance pass** — no output changes (regression diff vs frozen `bench/baseline.json`: 0 of all dev+test words, slugs 99/110, phrases 15/16). Decoder: direct-mapped step memo, reusable hypothesis buffers, allocation-free top-k, exact bound pruning, flat context tables; generational word memo instead of clear-all cache. Warm unique words ~33 → ~20.4 µs/word; running text ~60k → ~109–126k words/s. Core: wazn/tanvin split into helpers, duplicate stem decode removed, dead `tanvinMargin` path and the `WF` training toggle removed (retrained data byte-identical).

# Changelog

## 1.0.3

- Slug-only spelling rules: ayi → ai and word-final eyn → ein (پاییز → paiz, حسین → hosein); transliterate() unchanged.
- The shipped model is trained on train + dev; affix, wazn-margin and gate decisions are still made on dev with the train-only model, and wazn margins are tuned on cross-fitted dev rows. Pattern + ending pairs that rarely hold on the training words (e.g. تفعّل + ه) are switched off.
- Diacritics: a haraka before an unmarked ا / و / ی puts the vowel on that letter (مَاشین → mashin, شِیر → shir, نُور → nur, خُود → khod, هُوم → hum).
- Held-out test: 67.67 % → 69.09 % exact, 72.72 % → 73.88 % frequency-weighted. Slug cases 99 → 103/110. Bundle 149.5 KB gzip. No API changes. No word lists.

## Changes from PR #1 (included in 1.0.3)

- Hollow و is a consonant radical in Arabic patterns (تورم → tavarrom), not when it sits right after م (مونده stays munde).
- Broken-plural pattern فعایل (نتایج → natayej, فواید → favayed).
- Word-initial ی is the consonant y (یدک → yadak). Final ه after ا/آ is h.
- چون is chon, the majority pronunciation. The closed list of 30 function words did not grow.
- Documented the no-dictionary rule (AGENTS.md, README): no word lists, gazetteers, or per-word exceptions beyond those 30 function words.
- Held-out test, cleaned refs: 67.55 % → 67.67 % exact, 72.55 % → 72.72 % frequency-weighted. Slug cases stay 99/110. No API changes.

## 1.0.2

- Better short-vowel choice for conservative CvCC patterns (e.g. متن → matn).
- Better geminate-root nisba detection (e.g. ملی → melli; also کلی, فنی, حسی).
- No API changes.

## 1.0.1

- Export `./package.json` (`require('farsit/package.json')` now works).
- New logo; README with logo, badges and a link to the live demo (https://amiryxe.github.io/farsit/).
- No changes to the library code or API.

## 1.0.0

- First release.

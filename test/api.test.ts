import { describe, expect, it } from 'vitest';
import { explain, normalize, slugify, transliterate } from '../src/index';
import { FUNCTION_WORDS } from '../src/function-words';
import { render } from '../src/render';
import { SLUG_CASES } from './cases';

describe('headline words', () => {
  it('استقامت → esteghamat', () => expect(transliterate('استقامت')).toBe('esteghamat'));
  it('اصفهان → esfahan', () => expect(transliterate('اصفهان')).toBe('esfahan'));
});

describe('implicit tanvin (structural, no word list)', () => {
  const yes: [string, string][] = [
    ['بدون', 'bedun'], ['مدرسه', 'madrese'], ['تجربه', 'tajrobe'], // wazn must not override a confident free reading
    ['کرج', 'karaj'], ['مردم', 'mardom'], ['مادر', 'madar'], ['کنید', 'konid'], ['افراد', 'afrad'], ['اعمال', 'amal'], ['همدان', 'hamadan'], ['کشور', 'keshvar'], ['افزایش', 'afzayesh'], ['روش‌های', 'raveshhay'], ['استقامت', 'esteghamat'], ['اصلاحات', 'eslahat'], ['اصفهان', 'esfahan'], // 150 KB model
    ['صراحتا', 'sarahatan'], ['نسبتا', 'nesbatan'], ['نهایتا', 'nahayatan'], ['حقیقتا', 'haghighatan'], ['طبیعتا', 'tabiatan'], // ta marbuta
    ['ضمنا', 'zemnan'], ['شخصا', 'shakhsan'], ['قطعا', 'ghatan'], ['بعدا', 'badan'], ['قبلا', 'ghablan'], ['فعلا', 'felan'], ['حتما', 'hatman'], ['اصلا', 'aslan'], // فَعل
    ['واقعا', 'vaghean'], ['ظاهرا', 'zaheran'], ['دائما', 'daeman'], ['اخیرا', 'akhiran'], ['اساسا', 'asasan'], ['عموما', 'omuman'], ['دقیقا', 'daghighan'], // فاعل/فعیل/فعال/فعول
    ['اتفاقا', 'ettefaghan'], ['احتمالا', 'ehtemalan'], ['مخصوصا', 'makhsusan'], ['معمولا', 'mamulan'], ['مجددا', 'mojaddadan'], ['تدریجا', 'tadrijan'], ['تقریبا', 'taghriban'], ['مستقیما', 'mostaghiman'], // derived
  ];
  // known misses of the model — tracked, not hidden
  for (const [fa, en] of [['عمدتا', 'omdatan'], ['برنده', 'barande']]) it(`${fa} → ${en} (fixed by the train+dev model)`, () => expect(transliterate(fa)).toBe(en));
  for (const [fa, en] of [['روش', 'ravesh'], ['رشت', 'rasht'], ['کاملا', 'kamelan'], ['باعث', 'baes']]) it.fails(`${fa} → ${en} (known miss)`, () => expect(transliterate(fa)).toBe(en));
  for (const [fa, en] of yes) it(`${fa} → ${en}`, () => expect(transliterate(fa)).toBe(en));
  const no: [string, string][] = [['آقا', 'agha'], ['دنیا', 'donya'], ['صحرا', 'sahra'], ['تنها', 'tanha'], ['اینجا', 'inja'], ['آنجا', 'anja'], ['فردا', 'farda'], ['خدا', 'khoda'], ['ما', 'ma'], ['شما', 'shoma'], ['را', 'ra'],
    ['دریا', 'darya'], ['زیبا', 'ziba'], ['دانا', 'dana'], ['توانا', 'tavana'], ['بینا', 'bina'], ['آشنا', 'ashna'], ['چرا', 'chera'], ['کجا', 'koja'], ['حالا', 'hala'], ['بالا', 'bala'], ['پیدا', 'peyda'], ['هوا', 'hava'], ['صدا', 'seda'], ['سینما', 'sinama'], ['بیا', 'biya'],
    ['تقاضا', 'taghaza'], ['هرجا', 'harja'], ['درختا', 'derakhta'], ['اکتفا', 'ektefa']]; // defective masdars
  for (const [fa, en] of no) it(`${fa} keeps no tanvin`, () => expect(transliterate(fa)).toBe(en));
});

describe('Arabic plurals before wazn', () => {
  it('اصلاحات → eslahat', () => expect(transliterate('اصلاحات')).toBe('eslahat'));
  it('نتایج → natayej (فعایل)', () => expect(transliterate('نتایج')).toBe('natayej'));
  it('تورم → tavarrom (hollow و)', () => expect(transliterate('تورم')).toBe('tavarrom'));
  it('broken plurals stay a-: اخبار, افکار', () => { expect(transliterate('اخبار')).toBe('akhbar'); expect(transliterate('افکار')).toBe('afkar'); });
});

describe('Finglish conventions', () => {
  it('never uses x', () => {
    for (const [fa] of SLUG_CASES) expect(slugify(fa)).not.toMatch(/x/);
  });
  it('digraphs', () => {
    expect(render('xAne')).toBe('khane');
    expect(render('qazA')).toBe('ghaza');
    expect(render('Sahr')).toBe('shahr');
    expect(render('CAy')).toBe('chay');
    expect(render('ZApon')).toBe('zhapon');
  });
  it('geminated digraph is written once', () => expect(render('taSSakkor')).toBe('tashakkor'));
  it('drops the glottal stop', () => expect(render('?eSq')).toBe('eshgh'));
  it('longU option', () => expect(transliterate('نور', { longU: 'oo' })).toMatch(/oo/));
});

describe('normalisation', () => {
  it('unifies Arabic letters', () => expect(normalize('كتاب علي')).toBe('کتاب علی'));
  it('converts digits', () => expect(normalize('۱۴۰۳ و ٢٠٢٤')).toBe('1403 و 2024'));
  it('cleans ZWNJ at word edges', () => expect(normalize('\u200cکتاب\u200c')).toBe('کتاب'));
  it('Arabic and Persian spellings give one result', () => expect(transliterate('كتاب')).toBe(transliterate('کتاب')));
});

describe('diacritics', () => {
  it('tashdid doubles', () => expect(transliterate('مُحَمَّد')).toBe('mohammad'));
  it('harakat override the model', () => {
    expect(transliterate('مُلک')).toMatch(/^mo/);
    expect(transliterate('مِلک')).toMatch(/^me/);
    expect(transliterate('مَلک')).toMatch(/^ma/);
  });
  it('tanvin', () => expect(transliterate('حتماً')).toMatch(/an$/));
  it('a haraka before an unmarked ا / و / ی puts the vowel on that letter, never twice', () => {
    for (const [fa, en] of [['مَاشین', 'mashin'], ['کِتَاب', 'ketab'], ['بَابَا', 'baba'], ['شِیر', 'shir'], ['دِید', 'did'],
      ['نُور', 'nur'], ['رُوم', 'rum'], ['خُود', 'khod'], ['خُورشید', 'khorshid'], ['هُوم', 'hum']]) expect(transliterate(fa), fa).toBe(en);
  });
  it('…unless ا / و / ی is a consonant there', () => {
    for (const [fa, en] of [['هَوَا', 'havaa'], ['سِیَاه', 'seyaah'], ['مِیَان', 'meyaan'], ['بَیَان', 'bayaan'], ['پَیَام', 'payaam'], ['قُوَّت', 'ghovvat']])
      expect(transliterate(fa), fa).toBe(en);
  });
});

describe('slugify', () => {
  it('phrase', () => expect(slugify('سفر به اصفهان ۱۴۰۳')).toBe('safar-be-esfahan-1403'));
  it('separator', () => expect(slugify('سفر به اصفهان', { separator: '_' })).toBe('safar_be_esfahan'));
  it('maxLength cuts at a word boundary', () => expect(slugify('سفر به اصفهان ۱۴۰۳', { maxLength: 12 })).toBe('safar-be'));
  it('maxLength without separator hard-cuts', () => expect(slugify('اصفهان', { maxLength: 3 })).toBe('esf'));
  it('keepDigits false', () => expect(slugify('اصفهان ۱۴۰۳', { keepDigits: false })).toBe('esfahan'));
  it('lowercase false keeps Latin case', () => expect(slugify('سلام React', { lowercase: false })).toBe('salam-React'));
  it('mixed text and punctuation', () => expect(slugify('«تهران»، ایران!')).toBe('tehran-iran'));
  it('empty', () => expect(slugify('')).toBe(''));
});

describe('explain', () => {
  it('traces the wazn layer', () => {
    const t = explain('تغلیظ').tokens[0]; // familiar words (تحقیق) skip wazn via the confidence gate
    expect(t.persian && t.wazn?.name).toBe('تفعیل');
  });
  it('traces morphology', () => {
    const t = explain('بزرگ‌ترین').tokens[0];
    expect(t.persian && t.segments.map((s) => s.kind)).toEqual(['stem', 'suffix']);
  });
  it('output equals transliterate', () => {
    const s = 'دانشجویان دانشگاه تهران';
    expect(explain(s).output).toBe(transliterate(s));
  });
});

describe('handmade slug cases', () => {
  let pass = 0;
  for (const [fa, want] of SLUG_CASES) if (slugify(fa) === want) pass++;
  // no names/places list any more: cities and proper names come from the model alone (see bench/RESULTS.md)
  it(`≥ 75% of ${SLUG_CASES.length} handmade cases`, () => expect(pass / SLUG_CASES.length).toBeGreaterThanOrEqual(0.75));
});

describe('function words', () => {
  it('reads the fixed closed-class words', () => {
    expect(transliterate('و از به با را که')).toBe('va az be ba ra ke');
    expect(transliterate('چون')).toBe('chon');
    expect(explain('و').tokens[0]).toMatchObject({ functionWord: true });
  });
  it('stays a closed class of 30', () => {
    expect(Object.keys(FUNCTION_WORDS)).toHaveLength(30);
  });
});

describe('orthography (no word list)', () => {
  it('reads a word-initial ی as the consonant y', () => {
    expect(transliterate('یلدا')).toMatch(/^y/);
    expect(transliterate('یک')).toBe('yek');
  });
  it('reads ه after alef as h', () => {
    expect(transliterate('ماه')).toBe('mah');
    expect(transliterate('راه')).toBe('rah');
  });
});

describe('phrase ezafe', () => {
  for (const [fa, en] of [
    ['پارچه های زیبا', 'parche haye ziba'], ['پارچه‌های زیبا', 'parchehaye ziba'], ['درختای بلند', 'derakhtaye boland'],
    ['کتاب‌های من', 'ketabhaye man'], ['پارچه‌های قرمز و آبی', 'parchehaye ghermez va abi'],
    ['کتاب‌ها و دفترهای مدرسه', 'ketabha va daftarhaye madrese'], ['این پارچه‌های', 'in parchehay'],
    ['دانشجوی خوب', 'daneshjuye khub'], ['خانه‌ی بزرگ', 'khaneye bozorg'], ['صدای بلند.', 'sedaye boland.'],
    ['کتاب‌های می‌خرم', 'ketabhay mikharam'], ['زیبایی شهر', 'zibayi shahr'], ['ماهی بزرگ', 'mahi bozorg'], ['کتابی خوب', 'ketabi khub'],
  ] as const) it(`${fa} → ${en}`, () => expect(transliterate(fa)).toBe(en));
  it('slugify respects it', () => expect(slugify('پارچه های زیبا')).toBe('parche-haye-ziba'));
  it('can be switched off', () => expect(transliterate('درختای بلند', { ezafe: false })).toBe('derakhtay boland'));
  it('single words unchanged', () => expect(transliterate('درختای')).toBe('derakhtay'));
});

describe('conservative short-root wazn (no content-word list)', () => {
  for (const [fa, en] of [
    ['متن', 'matn'], ['ملی', 'melli'], ['کلی', 'kolli'], ['ملت', 'mellat'],
    ['فنی', 'fanni'], ['حسی', 'hessi'],
    ['حکم', 'hokm'], ['عمر', 'omr'], ['علم', 'elm'], ['فکر', 'fekr'],
    ['ولی', 'vali'], ['علی', 'ali'], ['قوی', 'ghavi'], ['نبی', 'nabi'], ['پری', 'pari'],
    ['کند', 'konad'], ['خبر', 'khabar'], ['لقب', 'laghab'], ['کرج', 'karaj'],
  ]) it(`${fa} → ${en} in text and slugs`, () => {
    expect(transliterate(fa)).toBe(en);
    expect(slugify(fa)).toBe(en);
  });

  it('traces the proposal and can disable it', () => {
    for (const [fa, name, free] of [['متن', 'فَعْل/فِعْل/فُعْل', 'moten'], ['ملی', 'فعّی', 'mali']]) {
      expect(explain(fa).tokens[0]).toMatchObject({ wazn: { name, accepted: true } });
      expect(transliterate(fa, { layers: { wazn: false } })).toBe(free);
    }
  });

  it('written vowels and tashdid remain authoritative', () => {
    expect(transliterate('مَتْن')).toBe('matn');
    expect(transliterate('مِلّی')).toBe('melli');
    expect(transliterate('کُلّی')).toBe('kolli');
    expect(transliterate('مَلی')).toBe('mali');
    expect(transliterate('مُتِن')).toBe('moten');
  });

  it('keeps ZWNJ compounds glued', () => {
    expect(transliterate('حسی‌لمسی')).toBe('hessilamsi');
    expect(slugify('حسی‌لمسی')).toBe('hessilamsi');
    expect(transliterate('کتاب‌ها')).toBe('ketabha');
    expect(slugify('کتاب‌ها')).toBe('ketabha');
  });
});

describe('slug-only spelling rules (general sound patterns, not words)', () => {
  it('ayi → ai and word-final eyn → ein in slugs only', () => {
    expect(slugify('پاییز')).toBe('paiz');
    expect(slugify('حسین')).toBe('hosein');
    expect(transliterate('پاییز')).toBe('payiz');
    expect(transliterate('حسین')).toBe('hoseyn');
  });
  it('is not applied to non-word-final eyn or to Latin pass-through text', () => {
    expect(slugify('قیمت')).toBe('gheymat');
    expect(slugify('Hoseyn Kayin')).toBe('hoseyn-kayin');
  });
});

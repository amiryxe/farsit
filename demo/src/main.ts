import { explain, slugify, transliterate, type Layers, type WordTrace } from '../../src/index';
import { render } from '../../src/render';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = $<HTMLTextAreaElement>('input');
const EXAMPLES = ['استقامت', 'اصفهان', 'کتاب‌های قدیمی شیراز', 'پارچه های زیبا', 'تحقیقات دانشگاه تهران', 'مستقیماً', 'مُحَمَّد', 'آموزش برنامه‌نویسی', 'خوشحالم که آمدی', 'قیمت دلار ۱۴۰۳', 'اخبار مختلف'];
const SRC_FA: Record<string, string> = { model: 'مدل آماری', wazn: 'وزن', morphology: 'ریخت‌شناسی', diacritic: 'اعراب' };
const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const ex = $('examples');
for (const e of EXAMPLES) {
  const b = document.createElement('button');
  b.textContent = e; b.type = 'button';
  b.onclick = () => { input.value = e; update(); };
  ex.append(b);
}

function options() {
  const layers: Layers = {};
  document.querySelectorAll<HTMLInputElement>('.layer').forEach((c) => { (layers as Record<string, boolean>)[c.dataset.layer!] = c.checked; });
  const max = +$<HTMLInputElement>('maxlen').value;
  return {
    layers,
    longU: $<HTMLInputElement>('longu').checked ? ('oo' as const) : ('u' as const),
    separator: $<HTMLInputElement>('sep').value,
    maxLength: max > 0 ? max : undefined,
    keepDigits: $<HTMLInputElement>('digits').checked,
  };
}

function wordCard(t: WordTrace & { persian: true }): string {
  const tags: string[] = [];
  if (t.functionWord) tags.push(`<span class="tag seg">واژه‌ی دستوری (ثابت)</span>`);
  if (t.wazn) tags.push(`<span class="tag wazn ${t.wazn.accepted ? '' : 'rejected'}" title="فاصله‌ی امتیاز: ${t.wazn.scoreGap.toFixed(2)}">وزن ${t.wazn.name} · ریشه ${[...t.wazn.root].join('-')}${t.wazn.accepted ? '' : ' (رد شد)'}</span>`);
  for (const s of t.segments) if (s.kind !== 'stem') tags.push(`<span class="tag seg">${s.kind === 'prefix' ? 'پیشوند' : 'پسوند'} ${s.text}</span>`);
  const letters = t.steps.map((s) => {
        if (s.letter === '\u200c') return `<div class="L zwnj" title="نیم‌فاصله"><span class="ch">·</span></div>`;
        const src = s.constraints[0]?.source ?? 'model';
        const why = s.constraints.length ? s.constraints.map((c) => `${SRC_FA[c.source]}: ${c.note}`).join('\n') : 'انتخاب مدل آماری';
        return `<div class="L s-${src}" title="${esc(why)}\nبرچسب داخلی: ${esc(s.label || '∅')}"><span class="ch">${s.letter}</span><span class="lb">${esc(render(s.label) || '∅')}</span></div>`;
      }).join('');
  return `<div class="word"><div class="word-head"><span class="fa">${esc(t.input)}</span><span class="lat">${esc(t.output)}</span>
    <span class="meta" dir="ltr">/${esc(t.phonemes)}/ · score ${t.score.toFixed(1)}</span>${tags.join('')}</div><div class="letters">${letters}</div></div>`;
}

function update() {
  const o = options();
  const t0 = performance.now();
  const tr = transliterate(input.value, o);
  const slug = slugify(input.value, o);
  const ms = performance.now() - t0;
  $('out-tr').textContent = tr || '—';
  $('out-slug').textContent = slug || '—';
  const e = explain(input.value, o);
  $('trace').innerHTML = e.tokens.filter((t): t is WordTrace & { persian: true } => t.persian).map(wordCard).join('') || '<p class="muted">یک واژه‌ی فارسی بنویسید.</p>';
  $('timing').textContent = `transliterate + slugify: ${ms.toFixed(2)} ms`;
}
input.addEventListener('input', update);
document.querySelectorAll('.opts input').forEach((el) => el.addEventListener('input', update));
document.querySelectorAll<HTMLButtonElement>('button.copy').forEach((b) => {
  b.onclick = async () => {
    const text = b.dataset.copy ?? (b.dataset.target ? $(b.dataset.target) : b.closest('.code')?.querySelector('pre'))?.textContent ?? '';
    try { await navigator.clipboard.writeText(text); b.textContent = 'کپی شد ✓'; } catch { b.textContent = 'خطا'; }
    setTimeout(() => { b.textContent = 'کپی'; }, 1400);
  };
});

// ---------------- illustrated explanation ----------------
const box = (x: number, y: number, w: number, h: number, fill: string, text: string, opts = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9" fill="${fill}"/><text x="${x + w / 2}" y="${y + h / 2 + 6}" text-anchor="middle" ${opts}>${text}</text>`;
const arrow = (x1: number, y1: number, x2: number, y2: number, c = '#94a3b8') =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="2" marker-end="url(#ah)"/>`;
const svg = (body: string, h = 170) => `<svg viewBox="0 0 300 ${h}" font-family="Vazirmatn Variable, sans-serif" font-size="17" direction="rtl">
  <defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#94a3b8"/></marker></defs>${body}</svg>`;
const mono = 'font-family="ui-monospace,Menlo,monospace" font-size="15" direction="ltr"';

const STEPS: { title: string; text: string; art: string }[] = [
  {
    title: 'یکسان‌سازی نوشتار',
    text: 'متن ورودی اغلب ترکیبی از حروف عربی و فارسی است: <code>ي</code> و <code>ك</code> به <code>ی</code> و <code>ک</code> تبدیل می‌شوند، اعداد فارسی و عربی لاتین می‌شوند، کشیده و نیم‌فاصله‌های اضافی حذف می‌شوند و اعراب برای لایه‌های بعد نگه داشته می‌شود.',
    art: svg(`${box(196, 20, 90, 40, '#fee2e2', 'كتاب')}${arrow(190, 40, 112, 40)}${box(14, 20, 90, 40, '#dcfce7', 'کتاب')}
      ${box(196, 76, 90, 40, '#fee2e2', '۱۴۰۳')}${arrow(190, 96, 112, 96)}${box(14, 76, 90, 40, '#dcfce7', '1403', mono)}
      ${box(196, 132, 90, 30, '#fef9c3', 'مُحَمَّد', 'font-size="15"')}${arrow(190, 147, 112, 147)}${box(14, 132, 90, 30, '#e0e7ff', 'م ح م د + اعراب', 'font-size="11"')}`),
  },
  {
    title: 'ریخت‌شناسی (پیشوند و پسوند)',
    text: 'تکه‌هایی که با نیم‌فاصله جدا شده‌اند تلفظ ثابت دارند: <code>می‌</code>، <code>‌ها</code>، <code>‌ترین</code>، <code>‌نویسی</code>. جدول این وندها به‌صورت خودکار از داده‌ی آموزشی استخراج شده (۷۶ وند با بیش از ۸۵٪ تلفظ یکسان) و مدل فقط باید ریشه را حدس بزند.',
    art: svg(`${box(170, 30, 120, 50, '#dbeafe', 'کتاب')}${box(40, 30, 120, 50, '#ede9fe', 'ها')}
      <text x="165" y="20" text-anchor="middle" font-size="12" fill="#64748b">نیم‌فاصله</text>
      <text x="230" y="110" text-anchor="middle" font-size="13" fill="#2563eb">ریشه ← مدل</text>
      <text x="100" y="110" text-anchor="middle" font-size="13" fill="#7c3aed">پسوند ← ثابت</text>
      <text x="150" y="150" text-anchor="middle" ${mono} fill="#0f766e">ketab + ha</text>`),
  },
  {
    title: 'وزن‌های عربی',
    text: 'بیشتر واژه‌های عربی فارسی یک ریشه‌ی سه‌حرفی‌اند که در یک «وزن» ریخته شده: <code>استقامت</code> = ریشه‌ی <code>ق-و-م</code> در وزن <code>استفاله</code> ← <code>esteghamat</code>. ۲۳ وزن تعریف شده و هر وزن فقط وقتی پذیرفته می‌شود که امتیاز مدل با آن کمتر از یک حاشیه افت کند. حاشیه‌ی هر وزن روی داده‌ی اعتبارسنجی تنظیم شده و وزن‌هایی که کمکی نکردند خاموش‌اند. <br><b>جمع عربی:</b> پسوندهای <code>ات / ین / ون</code> پیش از تطبیق وزن جدا می‌شوند و بعد برمی‌گردند؛ و چون جمع مکسّر (<code>اخبار</code>، <code>افکار</code> در وزن اَفعال) دوباره «ات» نمی‌گیرد، <code>اصلاحات</code> فقط می‌تواند مصدر اِفعال باشد ← <code>eslahat</code> (نه aslahat). <br><b>تنوین پنهان (ساختاری، بدون فهرست):</b> واژه‌ای که به «ا» ختم می‌شود وقتی <code>-an</code> می‌گیرد که بدنه‌اش عربی‌شکل باشد: یا <b>تای مربوطه</b> (<code>صراحت</code>+ا ← <code>sarahatan</code>، <code>نهایتا</code>، <code>طبیعتا</code>)، یا در یکی از وزن‌ها/باب‌ها بنشیند — مشتق‌ها (<code>احتمالا</code>=افتعال، <code>مخصوصا</code>=مفعول، <code>مستقیما</code>=مستفعل) و وزن‌های ساده با نشانه‌ی عربی (<code>ظاهرا</code>=فاعل با ظ، <code>شخصا</code>=فَعل با ص). صافی منفی: حرف فارسی (گ چ پ ژ)، آغاز با «آ»، بدنه‌ی مختوم به مصوت (<code>دنیا</code>، <code>تنها</code>)، الگوی فعلاء (<code>صحرا</code>) و مصدرهای معتل که «ا»ی خودِ ریشه است (<code>تقاضا</code>، <code>اکتفا</code>).',
    art: svg(`${[['ا', 'e'], ['س', 's'], ['ت', 'te'], ['ف', 'gh'], ['ا', 'a'], ['ل', 'ma'], ['ت', 't']].map(([c, l], i) => {
        const x = 258 - i * 40, root = c === 'ف' || c === 'ل';
        return `${box(x, 24, 36, 44, root ? '#fde68a' : '#f1f5f9', c)}<text x="${x + 18}" y="92" text-anchor="middle" ${mono} fill="${root ? '#b45309' : '#475569'}">${l}</text>`;
      }).join('')}
      <text x="150" y="130" text-anchor="middle" font-size="14" fill="#b45309">ف و ل جای حروف ریشه‌اند</text>
      <text x="150" y="158" text-anchor="middle" ${mono} fill="#0f766e">esteghamat</text>`),
  },
  {
    title: 'کسره‌ی اضافه در عبارت',
    text: 'در متن چندواژه‌ای، واژه‌ای که به «ی»ِ میانجی ختم می‌شود (پایه‌ی مختوم به ا / و / ه + ی: <code>‌های</code>، <code>درختای</code>، <code>دانشجوی</code>، <code>خانه‌ی</code>) و پس از آن یک واژه‌ی محتوایی همان عبارت می‌آید، کسره‌ی اضافه می‌گیرد: <code>پارچه های زیبا</code> ← <code>parche haye ziba</code>، <code>درختای بلند</code> ← <code>derakhtaye boland</code>، <code>کتاب‌های من</code> ← <code>ketabhaye man</code> (ضمیر مضاف‌الیه است). اضافه نمی‌شود: در پایان عبارت یا پیش از نشانه‌گذاری (<code>این پارچه‌های</code> ← hay)، پیش از حرف ربط/اضافه و فعل ربطی (و، که، را، از، به، است، بود…) و پیش از فعل با ساخت <code>می‌</code>/<code>نمی‌</code> یا <code>‌اند</code>. «ی» پس از صامت مصوت i است و دست نمی‌خورد (<code>کتابی</code>، <code>ماهی</code>، <code>زیبایی</code>). خروجی تک‌واژه تغییری نمی‌کند؛ با <code>ezafe: false</code> خاموش می‌شود.',
    art: svg(`${box(170, 30, 120, 50, '#dbeafe', 'درختای')}${box(40, 30, 120, 50, '#dcfce7', 'بلند')}
      <text x="150" y="120" text-anchor="middle" font-size="13" fill="#64748b">ی میانجی + واژه‌ی بعدی ← کسره</text>
      <text x="150" y="155" text-anchor="middle" ${mono} fill="#0f766e">derakhtay<tspan fill="#dc2626">e</tspan> boland</text>`),
  },
  {
    title: 'مدل آماری فشرده',
    text: 'برای باقی حروف، دو مدل کوچک که از ۴۷ هزار واژه‌ی برچسب‌خورده آموخته شده‌اند رأی می‌دهند: یک مدل n-گرم روی جفت‌های «حرف|صدا» که توالی را از چپ‌به‌راست می‌شناسد، و یک مدل پنجره‌ای که حروف <b>بعدی</b> را هم می‌بیند. جستجوی ویتربی با پرتوی ۸ بهترین مسیر را پیدا می‌کند و قواعد هجا (هیچ هجای فارسی با دو صامت شروع نمی‌شود و هیچ واژه‌ای به سه صامت ختم نمی‌شود) مسیرهای ناممکن را حذف می‌کنند. مدل هرس و فشرده شده تا کل کتابخانه زیر ۱۰۰ کیلوبایت gzip بماند.',
    art: svg(`${['ک', 'ر', 'د'].map((c, i) => `<text x="${250 - i * 95}" y="24" text-anchor="middle" font-weight="700">${c}</text>`).join('')}
      ${[['ka', 'ko', 'ke'], ['r', 'ra'], ['d']].map((col, i) => col.map((l, j) => {
        const x = 226 - i * 95, y = 38 + j * 42, best = (i === 0 && j === 0) || (i === 1 && j === 0) || i === 2;
        return box(x, y, 48, 32, best ? '#bfdbfe' : '#f1f5f9', l, mono);
      }).join('')).join('')}
      ${arrow(224, 54, 178, 54, '#2563eb')}${arrow(129, 54, 83, 54, '#2563eb')}${arrow(224, 96, 178, 58)}${arrow(224, 138, 178, 62)}
      <text x="150" y="162" text-anchor="middle" font-size="12" fill="#64748b">بهترین مسیر: kard</text>`),
  },
  {
    title: 'نگارش فینگلیش',
    text: 'در پایان صداها با قرارداد رایج وب ایرانی نوشته می‌شوند و هرگز از <code>x</code> استفاده نمی‌شود: <code>خ=kh</code>، <code>ش=sh</code>، <code>چ=ch</code>، <code>ژ=zh</code>، <code>ق/غ=gh</code>؛ عین و همزه حذف می‌شوند و مصوت‌های کوتاه <code>a e o</code> هستند.',
    art: svg(`${[['خ', 'kh'], ['ش', 'sh'], ['چ', 'ch'], ['ژ', 'zh'], ['ق', 'gh'], ['غ', 'gh'], ['ع', '∅'], ['آ', 'a']].map(([c, l], i) => {
        const x = 226 - (i % 4) * 70, y = 22 + Math.floor(i / 4) * 72;
        return `${box(x, y, 56, 34, '#f1f5f9', c)}<text x="${x + 28}" y="${y + 56}" text-anchor="middle" ${mono} fill="#0f766e">${l}</text>`;
      }).join('')}`),
  },
];
$('steps').innerHTML = STEPS.map((s, i) => `<div class="step">${s.art}<div><h3><span class="n">${fa(i + 1)}</span>${s.title}</h3><p>${s.text}</p></div></div>`).join('');

// measured 2026-11-01 (bench/RESULTS.md, tools/regress.ts) on Node 26, Apple Silicon
const STATS: [string, string][] = [
  ['67.7%', 'دقت دقیق روی واژه‌های کاملاً نادیده (۴٬۳۶۷ واژه‌ی آزمون، مرجع پاک‌شده)'],
  ['72.7%', 'همان دقت، وزن‌دار با بسامد'],
  ['59.3%', 'دقت دقیق با مرجع خام HomoRich (۶۵٫۵٪ وزن‌دار)'],
  ['20 µs', 'برای هر واژه‌ی یکتا (~49k واژه در ثانیه)'],
  ['~108k', 'واژه در ثانیه روی متن پیوسته'],
  ['146 KB', 'حجم gzip، شامل مدل (۱۳۰ KB با brotli)'],
  ['99/110', 'نمونه‌ی اسلاگ دست‌نویس · ۱۵/۱۶ عبارت'],
  ['68.6% / 64.2%', 'ما در برابر pinglish روی ۳٬۲۰۹ واژه‌ی آزمونی که در فرهنگ لغت pinglish نیستند'],
  ['0', 'وابستگی زمان اجرا'],
];
$('stats').innerHTML = STATS.map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join('');

update();

// install tabs (npm / pnpm / yarn)
document.querySelectorAll<HTMLElement>('.tabs').forEach((tabs) => {
  const pre = tabs.nextElementSibling!.querySelector('pre')!;
  tabs.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    b.onclick = () => {
      tabs.querySelectorAll('button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      pre.textContent = b.dataset.cmd!;
    };
  });
});

// live GitHub star count; the button works without it
fetch('https://api.github.com/repos/amiryxe/farsit', { headers: { Accept: 'application/vnd.github+json' } })
  .then((r) => (r.ok ? r.json() : Promise.reject()))
  .then((j: { stargazers_count?: number }) => {
    if (typeof j.stargazers_count !== 'number' || j.stargazers_count < 1) return;
    const n = j.stargazers_count.toLocaleString('fa-IR');
    document.querySelectorAll('.star-btn .count').forEach((el) => { el.textContent = n; });
  })
  .catch(() => {});

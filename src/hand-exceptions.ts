/**
 * Hand-curated pronunciations for high-frequency function words whose spelling is
 * genuinely ambiguous or irregular (و = "va", که = "ke"). Kept tiny on purpose:
 * everything else must come from rules or the model.
 */
export const HAND_EXCEPTIONS: Readonly<Record<string, string>> = {
  'و': 'va', 'که': 'ke', 'به': 'be', 'چه': 'Ce', 'نه': 'na', 'از': '?az', 'با': 'bA', 'تا': 'tA',
  'را': 'rA', 'در': 'dar', 'هم': 'ham', 'این': '?in', 'آن': '?An', 'یک': 'yek', 'اگر': '?agar',
  'اما': '?ammA', 'برای': 'barAye', 'خود': 'xod', 'او': '?u', 'ما': 'mA', 'شما': 'SomA', 'من': 'man',
  'تو': 'to', 'است': '?ast', 'بود': 'bud', 'شد': 'Sod', 'هر': 'har', 'چون': 'Cun', 'خواهر': 'xAhar',
  'خواب': 'xAb', 'خواست': 'xAst', 'خواندن': 'xAndan', 'خوش': 'xoS', 'خیلی': 'xeyli', 'همه': 'hame',
  'ایران': '?irAn', 'تهران': 'tehrAn', 'اصفهان': '?esfahAn', 'شیراز': 'SirAz', 'تبریز': 'tabriz',
  'مشهد': 'maShad', 'کرج': 'karaj', 'قم': 'qom', 'اهواز': '?ahvAz', 'کرمان': 'kermAn', 'رشت': 'raSt',
  'یزد': 'yazd',
};

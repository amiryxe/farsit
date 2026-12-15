/**
 * The only fixed pronunciations in the library: a small closed class of very common
 * function words (conjunctions, prepositions, pronouns, particles) whose short
 * spelling is ambiguous (و = "va", که = "ke"). Always on. No content words, names or places.
 */
export const FUNCTION_WORDS: Readonly<Record<string, string>> = {
  // conjunctions
  'و': 'va', 'یا': 'yA', 'اما': '?ammA', 'ولی': 'vali', 'اگر': '?agar', 'چون': 'Con', 'تا': 'tA', 'که': 'ke',
  // prepositions / postposition
  'از': '?az', 'به': 'be', 'با': 'bA', 'در': 'dar', 'بر': 'bar', 'برای': 'barAye', 'را': 'rA',
  // pronouns / determiners
  'من': 'man', 'تو': 'to', 'او': '?u', 'ما': 'mA', 'شما': 'SomA', 'خود': 'xod', 'این': '?in', 'آن': '?An',
  'هر': 'har', 'همه': 'hame', 'یک': 'yek',
  // particles
  'هم': 'ham', 'نه': 'na', 'چه': 'Ce', 'است': '?ast',
};

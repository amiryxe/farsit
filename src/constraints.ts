/**
 * A constraint narrows the labels the decoder may choose for one letter.
 * Every rule layer (diacritics, morphology, wazn) speaks this one language,
 * so the statistical decoder stays the single place where decisions are made.
 */
export interface Constraint {
  /** Which layer produced it — shown by `explain`. */
  source: 'diacritic' | 'morphology' | 'wazn' | 'orthography';
  /** Human-readable reason, e.g. "fatha → a". */
  note: string;
  test: (label: string) => boolean;
}

export type Constraints = Constraint[][];

export const exact = (label: string) => (l: string) => l === label;

export function toFilters(cs: Constraints): (((l: string) => boolean) | undefined)[] {
  return cs.map((list) => (list?.length ? (l: string) => list.every((c) => c.test(l)) : undefined));
}

export function addConstraint(cs: Constraints, i: number, c: Constraint): void {
  (cs[i] ??= []).push(c);
}

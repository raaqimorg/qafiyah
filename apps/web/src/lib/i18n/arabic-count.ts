import { match } from 'ts-pattern';

import { formatArabicNumber } from '@/lib/arabic';

export type ArabicNounForms = {
  readonly singular: string;
  readonly accusative: string;
  readonly dual: string;
  readonly plural: string;
};

const ARABIC_PLURAL_RULES = new Intl.PluralRules('ar');

export function countedNoun(count: number, nounForms: ArabicNounForms): string {
  return match(ARABIC_PLURAL_RULES.select(Math.abs(count)))
    .with('few', () => nounForms.plural)
    .with('many', () => nounForms.accusative)
    .with('zero', 'one', 'two', 'other', () => nounForms.singular)
    .exhaustive();
}

export function formatArabicCount({
  count,
  nounForms,
}: {
  readonly count: number;
  readonly nounForms: ArabicNounForms;
}): string {
  const absoluteCount = Math.abs(count);

  return match(ARABIC_PLURAL_RULES.select(absoluteCount))
    .with('zero', () => `لا ${nounForms.singular}`)
    .with('one', () => nounForms.singular)
    .with('two', () => nounForms.dual)
    .with(
      'few',
      'many',
      'other',
      () => `${formatArabicNumber(absoluteCount)} ${countedNoun(absoluteCount, nounForms)}`
    )
    .exhaustive();
}

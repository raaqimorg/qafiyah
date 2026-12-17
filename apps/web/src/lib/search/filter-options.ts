import type { TermStats } from '@/lib/api/schema-types';

export type SelectOption = {
  readonly value: string;
  readonly label: string;
  readonly poemCount?: number;
};

export const toSelectOptions = (terms: readonly TermStats[]): readonly SelectOption[] =>
  terms.map((term) => ({ value: term.slug, label: term.name, poemCount: term.poemCount }));

export type SearchFilterOptions = {
  readonly eras: readonly SelectOption[];
  readonly meters: readonly SelectOption[];
  readonly rhymes: readonly SelectOption[];
  readonly themes: readonly SelectOption[];
  readonly poemTypes: readonly SelectOption[];
  readonly collections: readonly SelectOption[];
};

const STANDARD_METER_SLUGS: readonly string[] = [
  'altawil',
  'almadid',
  'albasit',
  'alwafir',
  'alkamil',
  'alhazaj',
  'alrajz',
  'alramal',
  'alsarie',
  'almunsarih',
  'alkhafif',
  'almudare',
  'almuqtadab',
  'almujtath',
  'almutakarib',
  'almutadarak',
  'alkhabab',
];

const meterRank = (slug: string): number => STANDARD_METER_SLUGS.indexOf(slug);

export function sortMeterOptions(options: readonly SelectOption[]): readonly SelectOption[] {
  const standard = options
    .filter((option) => meterRank(option.value) !== -1)
    .sort((a, b) => meterRank(a.value) - meterRank(b.value));
  const rest = options
    .filter((option) => meterRank(option.value) === -1)
    .sort((a, b) => (b.poemCount ?? 0) - (a.poemCount ?? 0));
  return [...standard, ...rest];
}

export type SelectOption = {
  readonly value: string;
  readonly label: string;
  readonly poemCount?: number;
};

type TermRow = { readonly name: string; readonly slug: string; readonly poemCount: number };

export const toSelectOptions = (rows: readonly TermRow[]): readonly SelectOption[] =>
  rows.map((row) => ({ value: row.slug, label: row.name, poemCount: row.poemCount }));

export type SearchFilterOptions = {
  readonly eras: readonly SelectOption[];
  readonly meters: readonly SelectOption[];
  readonly rhymes: readonly SelectOption[];
  readonly themes: readonly SelectOption[];
  readonly poemTypes: readonly SelectOption[];
  readonly collections: readonly SelectOption[];
};

const STANDARD_METERS_ORDER: readonly string[] = [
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

const meterRank = (slug: string): number => STANDARD_METERS_ORDER.indexOf(slug);

export function sortMeterOptions(options: readonly SelectOption[]): readonly SelectOption[] {
  const standard = options
    .filter((option) => meterRank(option.value) !== -1)
    .sort((a, b) => meterRank(a.value) - meterRank(b.value));
  const rest = options
    .filter((option) => meterRank(option.value) === -1)
    .sort((a, b) => (b.poemCount ?? 0) - (a.poemCount ?? 0));
  return [...standard, ...rest];
}

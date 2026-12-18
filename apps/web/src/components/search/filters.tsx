import { ChevronDown, Filter, WholeWord } from 'lucide-react';
import { useId } from 'react';

import { Select } from '@/components/ui-extended/select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/class-names';
import { useMessages } from '@/lib/i18n/messages-context';
import { type SelectOption } from '@/lib/search/filter-options';
import { HEADING, SEARCH_TOOLS } from '@/styles/design-tokens';

import { PoetSelect } from './poet-filter';

import type { CountNoun, Messages } from '@/lib/i18n/messages/types';
import type React from 'react';

type MultiFilter = {
  readonly selected: readonly string[];
  readonly options: readonly SelectOption[];
  readonly onChange: (v: string[]) => void;
};

const FILTER_KEYS = ['eras', 'meters', 'poemTypes', 'themes', 'rhymes', 'collections'] as const;

type FilterKey = (typeof FILTER_KEYS)[number];

const BADGE_KEYS = ['poets', ...FILTER_KEYS] as const;

type BadgeKey = (typeof BADGE_KEYS)[number];

const FILTER_LABELS = {
  eras: 'erasLabel',
  meters: 'metersLabel',
  poemTypes: 'poemTypesLabel',
  themes: 'themesLabel',
  rhymes: 'rhymesLabel',
  collections: 'collectionsLabel',
} as const satisfies Record<FilterKey, keyof Messages['search']>;

export function FilterGrid({ children }: { readonly children: React.ReactNode }) {
  return <div className="grid w-full grid-cols-2 gap-4 md:grid-cols-3 md:gap-6">{children}</div>;
}

type FilterSelectProps = {
  readonly label: string;
  readonly noun: CountNoun;
  readonly options: readonly SelectOption[];
  readonly value: readonly string[];
  readonly onChange: (value: string[]) => void;
  readonly onOpenChange?: ((isOpen: boolean) => void) | undefined;
  readonly onEscape?: (() => void) | undefined;
};

export function FilterSelect({
  label,
  noun,
  options,
  value,
  onChange,
  onOpenChange,
  onEscape,
}: FilterSelectProps) {
  const text = useMessages().search;
  return (
    <Select
      label={label}
      options={options}
      value={value}
      placeholderNoun={noun}
      onChange={onChange}
      onOpenChange={onOpenChange}
      onEscape={onEscape}
      placeholder={text.allPlaceholder}
      allOptionLabel={text.allPlaceholder}
      showCounts={true}
    />
  );
}

type PoetFilter = {
  readonly selected: readonly string[];
  readonly names: ReadonlyMap<string, string>;
  readonly onChange: (slugs: string[]) => void;
};

type Props = {
  readonly poet: PoetFilter;
  readonly filters: Readonly<Record<FilterKey, MultiFilter>>;
};

export function SearchFilters({ poet, filters }: Props) {
  const titleId = useId();
  const text = useMessages().search;
  return (
    <section
      id="search-filters"
      aria-labelledby={titleId}
      className="flex flex-col gap-4 pt-4 pb-2 md:gap-6 md:pt-6 md:pb-4"
    >
      <h2 id={titleId} className={HEADING.panel}>
        {text.filtersTitle}
      </h2>
      <FilterGrid>
        <div className="col-span-2 md:col-span-3">
          <PoetSelect
            label={text.poetLabel}
            value={poet.selected}
            names={poet.names}
            onChange={poet.onChange}
          />
        </div>
        {FILTER_KEYS.map((key) => (
          <FilterSelect
            key={key}
            label={text[FILTER_LABELS[key]]}
            noun={key}
            options={filters[key].options}
            value={filters[key].selected}
            onChange={filters[key].onChange}
          />
        ))}
      </FilterGrid>
    </section>
  );
}

type FiltersButtonProps = {
  readonly onToggle: () => void;
  readonly isPanelOpen: boolean;
  readonly controls?: string;
};

export function FiltersButton({
  onToggle,
  isPanelOpen,
  controls = 'search-filters',
}: FiltersButtonProps) {
  const text = useMessages().search;
  return (
    <Button
      data-filters-toggle
      variant="toggle"
      size="lg"
      wrap
      className={SEARCH_TOOLS.button}
      onClick={onToggle}
      aria-expanded={isPanelOpen}
      aria-controls={controls}
    >
      <Icon icon={Filter} />
      <span>{text.filtersTitle}</span>
      <Icon
        icon={ChevronDown}
        className={cn('motion-safe:transition-transform', isPanelOpen && 'rotate-180')}
      />
    </Button>
  );
}

export function isExactToggleShown(flags: {
  readonly isFilterPanelOpen: boolean;
  readonly isExact: boolean;
  readonly hasCommittedQuery: boolean;
}): boolean {
  return flags.isFilterPanelOpen || flags.isExact || flags.hasCommittedQuery;
}

type ExactToggleProps = {
  readonly isExact: boolean;
  readonly onToggle: () => void;
};

export function ExactToggle({ isExact, onToggle }: ExactToggleProps) {
  const text = useMessages().search;
  return (
    <Button
      variant="toggle"
      size="lg"
      wrap
      className={SEARCH_TOOLS.button}
      onClick={onToggle}
      pressed={isExact}
    >
      <Icon icon={WholeWord} />
      <span>{text.exactLabel}</span>
    </Button>
  );
}

type FilterBadgesProps = {
  readonly selection: Readonly<Record<BadgeKey, readonly string[]>>;
};

export function FilterBadges({ selection }: FilterBadgesProps) {
  const messages = useMessages();
  return (
    <div className="flex flex-wrap justify-end gap-1">
      {BADGE_KEYS.filter((key) => selection[key].length > 0).map((key) => (
        <Badge key={key}>{messages.count(key, selection[key].length)}</Badge>
      ))}
    </div>
  );
}

import { ChevronDown, ChevronUp, Filter, WholeWord } from 'lucide-react';
import { useId } from 'react';

import { Select } from '@/components/ui-extended/select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { type SelectOption } from '@/lib/constants/taxonomy-data';
import { useMessages } from '@/lib/i18n/messages-context';

import type { Messages } from '@/lib/i18n/messages/types';

type MultiFilter = {
  readonly selected: readonly string[];
  readonly options: readonly SelectOption[];
  readonly onChange: (v: string | string[]) => void;
};

const FILTER_KEYS = ['eras', 'meters', 'poemTypes', 'themes', 'rhymes', 'collections'] as const;

type FilterKey = (typeof FILTER_KEYS)[number];

const FILTER_LABELS = {
  eras: 'erasLabel',
  meters: 'metersLabel',
  poemTypes: 'poemTypesLabel',
  themes: 'themesLabel',
  rhymes: 'rhymesLabel',
  collections: 'collectionsLabel',
} as const satisfies Record<FilterKey, keyof Messages['search']>;

type Props = {
  readonly filters: Readonly<Record<FilterKey, MultiFilter>>;
  readonly wantPoems: boolean;
};

export function Filters({ filters, wantPoems }: Props) {
  const titleId = useId();
  const text = useMessages().search;
  return (
    <section
      id="search-filters"
      aria-labelledby={titleId}
      className="px-1 pt-4 pb-2 md:pt-6 md:pb-4"
    >
      <h2 id={titleId} className="mb-4 text-body leading-tight text-text md:mb-6">
        {text.filtersTitle}
      </h2>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6">
        {(wantPoems ? FILTER_KEYS : FILTER_KEYS.slice(0, 1)).map((key) => (
          <Select
            key={key}
            label={text[FILTER_LABELS[key]]}
            options={filters[key].options}
            value={filters[key].selected}
            placeholderCount={key}
            onChange={filters[key].onChange}
            placeholder={text.allPlaceholder}
            allOptionLabel={text.allPlaceholder}
            multiple={true}
            sortOptions={false}
            showCounts={true}
          />
        ))}
      </div>
    </section>
  );
}

type FiltersButtonProps = {
  readonly onToggle: () => void;
  readonly filtersVisible: boolean;
};

export function FiltersButton({ onToggle, filtersVisible }: FiltersButtonProps) {
  const text = useMessages().search;
  return (
    <Button
      type="button"
      data-filters-toggle
      variant="toggle"
      size="lg"
      onClick={onToggle}
      className="justify-between gap-6"
      aria-label={text.filtersTitle}
      aria-expanded={filtersVisible}
      aria-controls="search-filters"
    >
      <Icon icon={Filter} />
      {filtersVisible ? <Icon icon={ChevronUp} /> : <Icon icon={ChevronDown} />}
    </Button>
  );
}

type ExactToggleProps = {
  readonly enabled: boolean;
  readonly onToggle: () => void;
};

export function ExactToggle({ enabled, onToggle }: ExactToggleProps) {
  const text = useMessages().search;
  return (
    <Button
      type="button"
      variant="toggle"
      size="lg"
      onClick={onToggle}
      aria-pressed={enabled}
      aria-label={enabled ? text.exactToggleDisableAria : text.exactToggleEnableAria}
    >
      <Icon icon={WholeWord} />
      <span>{text.exactLabel}</span>
    </Button>
  );
}

type FilterBadgesProps = {
  readonly selectedErasLength: number;
  readonly selectedMetersLength: number;
  readonly selectedPoemTypesLength: number;
  readonly selectedRhymesLength: number;
  readonly selectedThemesLength: number;
  readonly selectedCollectionsLength: number;
  readonly erasCount: string;
  readonly metersCount: string;
  readonly poemTypesCount: string;
  readonly themesCount: string;
  readonly rhymesCount: string;
  readonly collectionsCount: string;
};

export function FilterBadges({
  selectedErasLength,
  selectedMetersLength,
  selectedPoemTypesLength,
  selectedRhymesLength,
  selectedThemesLength,
  selectedCollectionsLength,
  erasCount,
  metersCount,
  poemTypesCount,
  themesCount,
  rhymesCount,
  collectionsCount,
}: FilterBadgesProps) {
  const badgeClassname = 'text-xxs md:text-micro text-text-subtle border-border';
  return (
    <div tabIndex={-1} className="flex flex-wrap justify-end gap-1">
      {selectedErasLength > 0 && (
        <Badge variant="outline" className={badgeClassname}>
          {erasCount}
        </Badge>
      )}
      {selectedMetersLength > 0 && (
        <Badge variant="outline" className={badgeClassname}>
          {metersCount}
        </Badge>
      )}
      {selectedPoemTypesLength > 0 && (
        <Badge variant="outline" className={badgeClassname}>
          {poemTypesCount}
        </Badge>
      )}
      {selectedThemesLength > 0 && (
        <Badge variant="outline" className={badgeClassname}>
          {themesCount}
        </Badge>
      )}
      {selectedRhymesLength > 0 && (
        <Badge variant="outline" className={badgeClassname}>
          {rhymesCount}
        </Badge>
      )}
      {selectedCollectionsLength > 0 && (
        <Badge variant="outline" className={badgeClassname}>
          {collectionsCount}
        </Badge>
      )}
    </div>
  );
}

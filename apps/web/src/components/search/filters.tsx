import { ChevronDown, ChevronUp, Filter, WholeWord } from 'lucide-react';
import { useId } from 'react';

import { Select } from '@/components/ui-extended/select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { type SelectOption } from '@/lib/constants/taxonomy-data';
import { useMessages } from '@/lib/i18n/messages-context';
import { cn } from '@/lib/utils';

type MultiFilter = {
  readonly selected: readonly string[];
  readonly options: readonly SelectOption[];
  readonly onChange: (v: string | string[]) => void;
};

type Props = {
  readonly filters: {
    readonly eras: MultiFilter;
    readonly meters: MultiFilter;
    readonly poemTypes: MultiFilter;
    readonly themes: MultiFilter;
    readonly rhymes: MultiFilter;
    readonly collections: MultiFilter;
  };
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
      <h2 id={titleId} className="mb-4 text-lg leading-tight text-text md:mb-6">
        {text.filtersTitle}
      </h2>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6">
        <Select
          label={text.erasLabel}
          options={filters.eras.options}
          value={filters.eras.selected}
          placeholderCount="eras"
          onChange={filters.eras.onChange}
          placeholder={text.allPlaceholder}
          allOptionLabel={text.allPlaceholder}
          multiple={true}
          sortOptions={false}
          showCounts={true}
        />

        {wantPoems && (
          <>
            <Select
              label={text.metersLabel}
              options={filters.meters.options}
              value={filters.meters.selected}
              placeholderCount="meters"
              onChange={filters.meters.onChange}
              placeholder={text.allPlaceholder}
              allOptionLabel={text.allPlaceholder}
              multiple={true}
              sortOptions={false}
              showCounts={true}
            />

            <Select
              label={text.poemTypesLabel}
              options={filters.poemTypes.options}
              value={filters.poemTypes.selected}
              placeholderCount="poemTypes"
              onChange={filters.poemTypes.onChange}
              placeholder={text.allPlaceholder}
              allOptionLabel={text.allPlaceholder}
              multiple={true}
              sortOptions={false}
              showCounts={true}
            />

            <Select
              label={text.themesLabel}
              options={filters.themes.options}
              value={filters.themes.selected}
              placeholderCount="themes"
              onChange={filters.themes.onChange}
              placeholder={text.allPlaceholder}
              allOptionLabel={text.allPlaceholder}
              multiple={true}
              sortOptions={false}
              showCounts={true}
            />

            <Select
              label={text.rhymesLabel}
              options={filters.rhymes.options}
              value={filters.rhymes.selected}
              placeholderCount="rhymes"
              onChange={filters.rhymes.onChange}
              placeholder={text.allPlaceholder}
              allOptionLabel={text.allPlaceholder}
              multiple={true}
              sortOptions={false}
              showCounts={true}
            />

            <Select
              label={text.collectionsLabel}
              options={filters.collections.options}
              value={filters.collections.selected}
              placeholderCount="collections"
              onChange={filters.collections.onChange}
              placeholder={text.allPlaceholder}
              allOptionLabel={text.allPlaceholder}
              multiple={true}
              sortOptions={false}
              showCounts={true}
            />
          </>
        )}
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
      tabIndex={0}
      data-filters-toggle
      variant="default"
      onClick={onToggle}
      className={cn(
        'flex h-12 items-center justify-between gap-6 rounded-md border bg-transparent px-4 text-base shadow-none transition-colors',
        filtersVisible
          ? 'border-text text-text hover:bg-surface-hover'
          : 'border-border text-text-subtle hover:bg-surface-hover hover:text-text-muted'
      )}
      aria-label={text.filtersTitle}
      aria-expanded={filtersVisible}
      aria-controls="search-filters"
    >
      <Filter tabIndex={-1} size={16} className="h-4 w-4" />
      {filtersVisible ? (
        <ChevronUp tabIndex={-1} size={16} className="h-4 w-4" />
      ) : (
        <ChevronDown tabIndex={-1} size={16} className="h-4 w-4" />
      )}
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
      tabIndex={0}
      variant="default"
      onClick={onToggle}
      aria-pressed={enabled}
      className={cn(
        'flex h-12 items-center justify-center gap-2 rounded-md border bg-transparent px-4 text-base shadow-none transition-colors',
        enabled
          ? 'border-text text-text hover:bg-surface-hover'
          : 'border-border text-text-subtle hover:bg-surface-hover hover:text-text-muted'
      )}
      aria-label={enabled ? text.exactToggleDisableAria : text.exactToggleEnableAria}
    >
      <WholeWord tabIndex={-1} size={16} className="h-4 w-4" />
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
  const badgeClassname = 'text-xs md:text-sm text-text-subtle border-border';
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

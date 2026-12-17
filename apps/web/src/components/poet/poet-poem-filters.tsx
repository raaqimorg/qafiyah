import { useRef, useState } from 'react';

import { FilterGrid, FilterSelect, FiltersButton } from '@/components/search/filters';
import { Badge } from '@/components/ui/badge';
import { textLinkVariants } from '@/components/ui/text-link';
import { cn } from '@/lib/class-names';
import { useMessages } from '@/lib/i18n/messages-context';
import {
  hasPoetFilters,
  POET_FACET_LIST,
  type PoetFilterKey,
  type PoetFilterSelection,
  samePoetFilters,
} from '@/lib/poets/poet-filters';
import { toSelectOptions } from '@/lib/search/filter-options';
import { SEARCH_TOOLS } from '@/styles/design-tokens';

import type { PoetFacets } from '@/lib/api/result-types';
import type { CountKind, Messages } from '@/lib/i18n/messages/types';
import type React from 'react';

type FilterField = {
  readonly key: PoetFilterKey;
  readonly label: keyof Messages['search'];
  readonly count: CountKind;
};

const FILTERS: readonly FilterField[] = [
  { key: 'meter', label: 'metersLabel', count: 'meters' },
  { key: 'theme', label: 'themesLabel', count: 'themes' },
  { key: 'rhyme', label: 'rhymesLabel', count: 'rhymes' },
];

type Props = {
  readonly facets: PoetFacets;
  readonly selected: PoetFilterSelection;
  readonly clearHref: string;
  readonly onApply: (next: PoetFilterSelection) => void;
  readonly onClearClick: (event: React.MouseEvent<HTMLAnchorElement>) => void;
};

export function PoetPoemFilters({ facets, selected, clearHref, onApply, onClearClick }: Props) {
  const messages = useMessages();
  const [isPanelOpen, setIsPanelOpen] = useState(() => hasPoetFilters(selected));
  const [draft, setDraft] = useState<PoetFilterSelection | null>(null);
  const openRef = useRef<PoetFilterKey | null>(null);
  const isCancelledRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const shown = draft ?? selected;

  const applyFilters = (next: PoetFilterSelection) => {
    if (!samePoetFilters(next, selected)) onApply(next);
  };

  const handleChange = (key: PoetFilterKey, value: string[]) => {
    const next: PoetFilterSelection = {
      ...shown,
      [key]: value,
    };
    if (openRef.current === key) {
      setDraft(next);
      return;
    }
    setDraft(null);
    applyFilters(next);
  };

  const handleOpenChange = (key: PoetFilterKey, isOpen: boolean) => {
    openRef.current = isOpen ? key : null;
    if (isOpen) return;
    const isCancelled = isCancelledRef.current;
    isCancelledRef.current = false;
    setDraft(null);
    if (!isCancelled && draft !== null) applyFilters(draft);
  };

  const handleEscape = () => {
    isCancelledRef.current = true;
  };

  const handleClearClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    onClearClick(event);
    if (event.defaultPrevented) {
      rootRef.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
    }
  };

  return (
    <div ref={rootRef} className="flex w-full flex-col items-start gap-4">
      <div className={cn(SEARCH_TOOLS.row, 'w-full')}>
        <FiltersButton
          controls="poet-filters"
          isPanelOpen={isPanelOpen}
          onToggle={() => setIsPanelOpen((open) => !open)}
        />
        {!isPanelOpen && (
          <div className="flex flex-wrap justify-end gap-1">
            {FILTERS.filter(({ key }) => selected[key].length > 0).map(({ key, count }) => (
              <Badge key={key}>{messages.count(count, selected[key].length)}</Badge>
            ))}
          </div>
        )}
      </div>
      {isPanelOpen && (
        <div id="poet-filters" className="w-full">
          <FilterGrid>
            {FILTERS.map(({ key, label, count }) => (
              <FilterSelect
                key={key}
                label={messages.search[label]}
                kind={count}
                options={toSelectOptions(facets[POET_FACET_LIST[key]])}
                value={shown[key]}
                onChange={(value) => handleChange(key, value)}
                onOpenChange={(open) => handleOpenChange(key, open)}
                onEscape={handleEscape}
              />
            ))}
          </FilterGrid>
        </div>
      )}
      {hasPoetFilters(selected) && (
        <a
          href={clearHref}
          onClick={handleClearClick}
          className={cn(textLinkVariants({ variant: 'subtle' }), 'text-caption')}
        >
          {messages.chrome.clearAll}
        </a>
      )}
    </div>
  );
}

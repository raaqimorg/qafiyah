import { useRef, useState } from 'react';

import { Select } from '@/components/ui-extended/select';
import { textLinkVariants } from '@/components/ui/text-link';
import { toSelectOptions } from '@/lib/constants/taxonomy-data';
import { useMessages } from '@/lib/i18n/messages-context';
import {
  hasPoetFilters,
  POET_FACET_LIST,
  type PoetFilterKey,
  type PoetFilterSelection,
  samePoetFilters,
} from '@/lib/poet-filters';
import { cn } from '@/lib/utils';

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
  const [draft, setDraft] = useState<PoetFilterSelection | null>(null);
  const openRef = useRef<PoetFilterKey | null>(null);
  const isCancelledRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const shown = draft ?? selected;

  const applyFilters = (next: PoetFilterSelection) => {
    if (!samePoetFilters(next, selected)) onApply(next);
  };

  const handleChange = (key: PoetFilterKey, value: string | string[]) => {
    const next: PoetFilterSelection = {
      ...shown,
      [key]: typeof value === 'string' ? [value] : value,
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
      <div className="grid w-full grid-cols-2 gap-4 md:grid-cols-3 md:gap-6">
        {FILTERS.map(({ key, label, count }) => (
          <Select
            key={key}
            label={messages.search[label]}
            options={toSelectOptions(facets[POET_FACET_LIST[key]])}
            value={shown[key]}
            placeholderCount={count}
            onChange={(value) => handleChange(key, value)}
            onOpenChange={(isOpen) => handleOpenChange(key, isOpen)}
            onEscape={handleEscape}
            placeholder={messages.search.allPlaceholder}
            allOptionLabel={messages.search.allPlaceholder}
            multiple={true}
            sortOptions={false}
            showCounts={true}
          />
        ))}
      </div>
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

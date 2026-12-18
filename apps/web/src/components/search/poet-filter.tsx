import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import {
  ALL_OPTION_VALUE,
  closeOnTab,
  SelectOptionContent,
  SelectShell,
} from '@/components/ui-extended/select';
import { Command, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { apiBrowser } from '@/lib/api/browser-client';
import { localeParam } from '@/lib/i18n/locales';
import { useMessages } from '@/lib/i18n/messages-context';
import { queryInputError, sanitizeQueryInput } from '@/lib/search/search-query-input';

import type { PoetSearchResult } from '@/lib/api/schema-types';
import type { Locale } from '@qafiyah/config';

const POET_SEARCH_DELAY_MILLISECONDS = 250;
const POET_OPTIONS_STALE_TIME_MILLISECONDS = 5 * 60 * 1000;

async function searchPoets(query: string, locale: Locale): Promise<readonly PoetSearchResult[]> {
  const { data, response } = await apiBrowser.GET('/search', {
    params: { query: { query, sections: ['poets'], exact: false, ...localeParam(locale) } },
  });
  if (data === undefined) throw new Error(`poet search failed with HTTP ${response.status}`);
  return data.poets?.data ?? [];
}

async function findPoetName(slug: string, locale: Locale): Promise<string | null> {
  const { data, response } = await apiBrowser.GET('/poems', {
    params: { query: { poet: [slug], ...localeParam(locale) } },
  });
  if (data === undefined) throw new Error(`poet name request failed with HTTP ${response.status}`);
  return data.data[0]?.poet.name ?? null;
}

const poetNameKey = (slug: string | undefined, locale: Locale) =>
  ['search', 'poet-name', slug, locale] as const;

export function usePoetName(slug: string | undefined, locale: Locale) {
  return useQuery({
    queryKey: poetNameKey(slug, locale),
    queryFn: () => (slug === undefined ? null : findPoetName(slug, locale)),
    enabled: slug !== undefined,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

function useDelayedValue(value: string, delayMilliseconds: number): string {
  const [delayed, setDelayed] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(value), delayMilliseconds);
    return () => clearTimeout(timer);
  }, [value, delayMilliseconds]);
  return delayed;
}

type Props = {
  readonly label: string;
  readonly value: readonly string[];
  readonly name: string | null;
  readonly onChange: (slug: string | null) => void;
};

export function PoetSelect({ label, value, name, onChange }: Props) {
  const messages = useMessages();
  const { locale } = messages;
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState('');
  const searchText = useDelayedValue(text.trim(), POET_SEARCH_DELAY_MILLISECONDS);
  const canSearch = searchText !== '' && queryInputError(searchText, messages) === null;
  const chosenSlug = value[0];

  const options = useQuery({
    queryKey: ['search', 'poet-options', searchText, locale],
    queryFn: () => searchPoets(searchText, locale),
    enabled: isOpen && canSearch,
    placeholderData: keepPreviousData,
    staleTime: POET_OPTIONS_STALE_TIME_MILLISECONDS,
    refetchOnWindowFocus: false,
  });

  const shownValue = (): string => {
    if (chosenSlug === undefined) return messages.search.allPlaceholder;
    return name ?? messages.count('poets', 1);
  };

  const clear = () => {
    onChange(null);
    setIsOpen(false);
  };

  const choose = (poet: PoetSearchResult) => {
    if (poet.slug === chosenSlug) {
      clear();
      return;
    }
    queryClient.setQueryData(poetNameKey(poet.slug, locale), poet.name);
    onChange(poet.slug);
    setIsOpen(false);
  };

  const shownPoets = text.trim() === '' ? [] : (options.data ?? []);

  const status = (): string | null => {
    if (text.trim() === '' || !canSearch) return null;
    if (options.isError) return messages.errors.loadFailed;
    if (options.isFetching && shownPoets.length === 0) return messages.search.searching;
    if (options.isSuccess && shownPoets.length === 0) return messages.layout.noMatches;
    return null;
  };
  const statusText = status();

  return (
    <SelectShell
      label={label}
      shownValue={shownValue()}
      isEmpty={chosenSlug === undefined}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      onClear={() => onChange(null)}
    >
      <Command
        className="min-h-0"
        shouldFilter={false}
        onKeyDown={closeOnTab(() => setIsOpen(false))}
      >
        <CommandInput
          value={text}
          onValueChange={(raw) => setText(sanitizeQueryInput(raw, messages))}
          placeholder={messages.search.poetSearchPlaceholder}
          aria-label={messages.search.poetSearchPlaceholder}
        />
        <CommandList label={label} className="min-h-0" aria-busy={options.isFetching}>
          <CommandItem
            value={ALL_OPTION_VALUE}
            aria-checked={chosenSlug === undefined}
            onSelect={clear}
          >
            <SelectOptionContent
              label={messages.search.allPlaceholder}
              isChosen={chosenSlug === undefined}
              showCounts={false}
              poemCount={undefined}
            />
          </CommandItem>
          {shownPoets.map((poet) => (
            <CommandItem
              key={poet.slug}
              value={poet.slug}
              aria-checked={poet.slug === chosenSlug}
              onSelect={() => choose(poet)}
            >
              <SelectOptionContent
                label={poet.name}
                isChosen={poet.slug === chosenSlug}
                showCounts={false}
                poemCount={undefined}
                detail={poet.era.name}
              />
            </CommandItem>
          ))}
          {text.trim() === '' && chosenSlug !== undefined && (
            <CommandItem value={chosenSlug} aria-checked onSelect={clear}>
              <SelectOptionContent
                label={name ?? messages.count('poets', 1)}
                isChosen
                showCounts={false}
                poemCount={undefined}
              />
            </CommandItem>
          )}
        </CommandList>
        <p
          role="status"
          className="px-2 py-4 text-center text-caption text-text-muted empty:hidden"
        >
          {statusText ?? ''}
        </p>
      </Command>
    </SelectShell>
  );
}

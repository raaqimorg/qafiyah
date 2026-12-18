import { keepPreviousData, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import * as v from 'valibot';

import {
  ALL_OPTION_VALUE,
  closeOnTab,
  SelectOptionContent,
  SelectShell,
  toggleOption,
} from '@/components/ui-extended/select';
import { Command, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { poetSlugSchema } from '@/lib/api/brands';
import { apiBrowser } from '@/lib/api/browser-client';
import { localeParam } from '@/lib/i18n/locales';
import { useMessages } from '@/lib/i18n/messages-context';
import { splitCsvSlugs } from '@/lib/search/csv-filters';
import { queryInputError, sanitizeQueryInput } from '@/lib/search/search-query-input';

import type { PoetSearchResult } from '@/lib/api/schema-types';
import type { Locale } from '@qafiyah/config';

export const MAX_POETS = 5;
const POET_SEARCH_DELAY_MILLISECONDS = 250;
const POET_OPTIONS_STALE_TIME_MILLISECONDS = 5 * 60 * 1000;

async function searchPoets(query: string, locale: Locale): Promise<readonly PoetSearchResult[]> {
  const { data, response } = await apiBrowser.GET('/search', {
    params: { query: { query, sections: ['poets'], exact: false, ...localeParam(locale) } },
  });
  if (data === undefined) throw new Error(`poet search failed with HTTP ${response.status}`);
  return data.poets?.data ?? [];
}

type PoetName = { readonly slug: string; readonly name: string | null };

async function findPoetName(slug: string, locale: Locale): Promise<PoetName> {
  const { data, response } = await apiBrowser.GET('/poems', {
    params: { query: { poet: [slug], ...localeParam(locale) } },
  });
  if (data === undefined) throw new Error(`poet name request failed with HTTP ${response.status}`);
  return { slug, name: data.data[0]?.poet.name ?? null };
}

const poetNameKey = (slug: string, locale: Locale) =>
  ['search', 'poet-name', slug, locale] as const;

export function parsePoetSlugs(raw: string): string[] {
  const valid = splitCsvSlugs(raw).filter((slug) => v.is(poetSlugSchema, slug));
  return [...new Set(valid)].slice(0, MAX_POETS);
}

function namesBySlug(results: readonly { readonly data?: PoetName | undefined }[]) {
  return new Map(
    results.flatMap(({ data }) =>
      data?.name === undefined || data.name === null ? [] : [[data.slug, data.name] as const]
    )
  );
}

export function usePoetNames(
  slugs: readonly string[],
  locale: Locale
): ReadonlyMap<string, string> {
  return useQueries({
    queries: slugs.map((slug) => ({
      queryKey: poetNameKey(slug, locale),
      queryFn: () => findPoetName(slug, locale),
      staleTime: Infinity,
      refetchOnWindowFocus: false,
    })),
    combine: namesBySlug,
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
  readonly names: ReadonlyMap<string, string>;
  readonly onChange: (slugs: string[]) => void;
};

export function PoetSelect({ label, value, names, onChange }: Props) {
  const messages = useMessages();
  const { locale } = messages;
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState('');
  const searchText = useDelayedValue(text.trim(), POET_SEARCH_DELAY_MILLISECONDS);
  const canSearch = searchText !== '' && queryInputError(searchText, messages) === null;
  const isFull = value.length >= MAX_POETS;
  const nameOf = (slug: string): string => names.get(slug) ?? messages.count('poets', 1);

  const options = useQuery({
    queryKey: ['search', 'poet-options', searchText, locale],
    queryFn: () => searchPoets(searchText, locale),
    enabled: isOpen && canSearch,
    placeholderData: keepPreviousData,
    staleTime: POET_OPTIONS_STALE_TIME_MILLISECONDS,
    refetchOnWindowFocus: false,
  });

  const shownValue = (): string => {
    const [only] = value;
    if (only === undefined) return messages.search.allPlaceholder;
    if (value.length === 1) return nameOf(only);
    return messages.count('poets', value.length);
  };

  const clearAll = () => {
    onChange([]);
    setIsOpen(false);
  };

  const toggle = (slug: string, name?: string) => {
    if (name !== undefined) queryClient.setQueryData(poetNameKey(slug, locale), { slug, name });
    onChange(toggleOption(value, slug));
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
      isEmpty={value.length === 0}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      onClear={() => onChange([])}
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
            aria-checked={value.length === 0}
            onSelect={clearAll}
          >
            <SelectOptionContent
              label={messages.search.allPlaceholder}
              isChosen={value.length === 0}
              showCounts={false}
              poemCount={undefined}
            />
          </CommandItem>
          {text.trim() === '' &&
            value.map((slug) => (
              <CommandItem key={slug} value={slug} aria-checked onSelect={() => toggle(slug)}>
                <SelectOptionContent
                  label={nameOf(slug)}
                  isChosen
                  showCounts={false}
                  poemCount={undefined}
                />
              </CommandItem>
            ))}
          {shownPoets.map((poet) => {
            const isChosen = value.includes(poet.slug);
            return (
              <CommandItem
                key={poet.slug}
                value={poet.slug}
                aria-checked={isChosen}
                disabled={!isChosen && isFull}
                onSelect={() => toggle(poet.slug, poet.name)}
              >
                <SelectOptionContent
                  label={poet.name}
                  isChosen={isChosen}
                  showCounts={false}
                  poemCount={undefined}
                  detail={poet.era.name}
                />
              </CommandItem>
            );
          })}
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

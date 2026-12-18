import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { messagesFor } from '@/lib/i18n/messages';

import { MAX_POETS, parsePoetSlugs, PoetSelect } from './poet-filter';

const messages = messagesFor('ar');

const render = (selected: readonly string[], names: ReadonlyMap<string, string> = new Map()) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <PoetSelect
        label={messages.search.poetLabel}
        value={selected}
        names={names}
        onChange={() => {}}
      />
    </QueryClientProvider>
  );

describe('PoetSelect', () => {
  it('shows the "all" placeholder when no poet is chosen', () => {
    expect(render([])).toContain(messages.search.allPlaceholder);
  });

  it('shows one chosen poet by name once the name is known', () => {
    expect(render(['tQHW'], new Map([['tQHW', 'أبو نواس']]))).toContain('أبو نواس');
  });

  it('shows "one poet" until the name of a poet from the address arrives', () => {
    expect(render(['tQHW'])).toContain(messages.count('poets', 1));
  });

  it('counts several chosen poets, like the other filters', () => {
    const names = new Map([
      ['tQHW', 'أبو نواس'],
      ['tutR', 'البحتري'],
    ]);
    expect(render(['tQHW', 'tutR'], names)).toContain(messages.count('poets', 2));
  });
});

describe('parsePoetSlugs', () => {
  it('reads the poets of the address in order', () => {
    expect(parsePoetSlugs('tQHW,tutR')).toStrictEqual(['tQHW', 'tutR']);
  });

  it('drops a malformed slug, so it is never sent', () => {
    expect(parsePoetSlugs('tQHW,<script>,abc,abcde')).toStrictEqual(['tQHW']);
  });

  it('drops a repeated poet', () => {
    expect(parsePoetSlugs('tQHW,tQHW')).toStrictEqual(['tQHW']);
  });

  it(`keeps at most ${MAX_POETS} poets, so the address cannot ask for more names than that`, () => {
    expect(parsePoetSlugs('aaaa,bbbb,cccc,dddd,eeee,ffff')).toStrictEqual([
      'aaaa',
      'bbbb',
      'cccc',
      'dddd',
      'eeee',
    ]);
  });
});

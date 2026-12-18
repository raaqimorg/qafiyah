import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { messagesFor } from '@/lib/i18n/messages';

import { PoetSelect } from './poet-filter';

const messages = messagesFor('ar');

const render = (selected: readonly string[], name: string | null = null) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <PoetSelect
        label={messages.search.poetLabel}
        value={selected}
        name={name}
        onChange={() => {}}
      />
    </QueryClientProvider>
  );

describe('PoetSelect', () => {
  it('shows the "all" placeholder when no poet is chosen', () => {
    expect(render([])).toContain(messages.search.allPlaceholder);
  });

  it('shows the chosen poet by name once the name is known', () => {
    expect(render(['tQHW'], 'أبو نواس')).toContain('أبو نواس');
  });

  it('shows "one poet" until the name of a poet from the address arrives', () => {
    expect(render(['tQHW'])).toContain(messages.count('poets', 1));
  });
});

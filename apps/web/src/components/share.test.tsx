import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MessagesProvider } from '@/lib/i18n/messages-context';

import { QuoteShareButton, ShareButton } from './share';

const html = renderToStaticMarkup(<ShareButton title="Share" body="Body" path="/poems/Abcd" />);

describe('ShareSheet', () => {
  it('sets the sheet title above its rows with the subheading token', () => {
    expect(html).toMatch(/<h2[^>]*class="[^"]*text-subheading[^"]*"[^>]*>Share<\/h2>/);
  });

  it('rounds and lifts the sheet with tokens', () => {
    const dialog = /<dialog[^>]*class="([^"]*)"/.exec(html)?.[1] ?? '';
    expect(dialog).toContain('rounded-t-sheet');
    expect(dialog).toContain('shadow-overlay');
    expect(dialog).toContain('backdrop:bg-overlay');
    expect(dialog).not.toContain('rounded-t-3xl');
  });

  it('draws every network row as a 48 px ghost button', () => {
    const rows = [...html.matchAll(/<li><a [^>]*class="([^"]*)"/g)].map((match) => match[1] ?? '');
    expect(rows).toHaveLength(4);
    for (const classes of rows) expect(classes).toContain('h-control-lg');
  });
});

describe('QuoteShareButton', () => {
  it('floats a labelled share button at the given height that opens the sheet', () => {
    const quote = renderToStaticMarkup(
      <MessagesProvider locale="en">
        <QuoteShareButton top={120} onShare={() => {}} />
      </MessagesProvider>
    );
    expect(quote).toMatch(/<button[^>]*aria-haspopup="dialog"/);
    expect(quote).toContain('top:120px');
    expect(quote).toContain('absolute');
  });
});

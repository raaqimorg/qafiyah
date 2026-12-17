import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { RandomPoemButton, RandomPoemLink } from './random-poem-button';

const link = (status: 'idle' | 'loading' | 'error') =>
  renderToStaticMarkup(<RandomPoemLink locale="en" status={{ kind: status }} onClick={() => {}} />);

describe('RandomPoemLink', () => {
  it('lets the visible text name the link in every state', () => {
    for (const status of ['idle', 'loading', 'error'] as const) {
      expect(link(status)).not.toContain('aria-label');
    }
  });

  it('shows the failure text and announces it in a status region', () => {
    const html = link('error');
    expect(html).toContain('Could not load. Tap to try again.');
    expect(html).toMatch(/role="status"[^>]*>Could not load\. Tap to try again\.<\/span>/);
  });

  it('keeps the status region empty while idle or loading', () => {
    expect(link('idle')).toMatch(/role="status"[^>]*><\/span>/);
    expect(link('loading')).toMatch(/role="status"[^>]*><\/span>/);
  });

  it('names the link while the spinner shows', () => {
    expect(link('loading')).toMatch(/<span class="sr-only">Random poem<\/span>/);
  });

  it('keeps the hidden label in place while loading, so the link keeps its width', () => {
    expect(link('loading')).toMatch(/<span class="invisible">Random poem<\/span>/);
  });

  it('drops aria-busy, which a link ignores', () => {
    expect(link('loading')).not.toContain('aria-busy');
  });

  it('pads like the other footer links', () => {
    const html = link('idle');
    expect(html).toContain(' px-2 ');
    expect(html).toContain('sm:px-3');
  });

  it('renders the button idle', () => {
    expect(renderToStaticMarkup(<RandomPoemButton locale="en" />)).toContain('Random poem');
  });
});

describe('the random poem button source', () => {
  it('uses the shared isPlainClick helper', () => {
    const source = readFileSync(join(import.meta.dirname, 'random-poem-button.tsx'), 'utf8');
    expect(source).toContain('isPlainClick');
    expect(source).not.toContain('event.metaKey');
  });
});

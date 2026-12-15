import { BookOpen } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { StateMessage } from './state-message';

describe('StateMessage', () => {
  it('names the loading spinner for screen readers and hides the icon', () => {
    const html = renderToStaticMarkup(<StateMessage variant="loading" text="Searching" />);
    expect(html).toMatch(/<span class="sr-only">Searching<\/span>/);
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
  });

  it('shows a visible detail line under the spinner', () => {
    const html = renderToStaticMarkup(
      <StateMessage variant="loading" text="Searching" detail="Still trying" />
    );
    expect(html).toMatch(/<p[^>]*>Still trying<\/p>/);
  });

  it('renders the empty text and detail with no live role, so the page owns announcements', () => {
    const html = renderToStaticMarkup(
      <StateMessage variant="empty" text="No poets" detail="Try another name" />
    );
    expect(html).toContain('No poets');
    expect(html).toContain('Try another name');
    expect(html).not.toContain('role=');
  });

  it('draws the search icon in the empty state unless the caller names another', () => {
    const plain = renderToStaticMarkup(<StateMessage variant="empty" text="None" />);
    const named = renderToStaticMarkup(
      <StateMessage variant="empty" text="None" icon={BookOpen} />
    );
    expect(plain).toContain('lucide-search');
    expect(named).toContain('lucide-book-open');
    expect(named).not.toContain('lucide-search');
  });

  it('announces an error as an alert with the support address', () => {
    const html = renderToStaticMarkup(<StateMessage variant="error" text="Failed" locale="en" />);
    expect(html).toMatch(/role="alert"[\s\S]*Failed/);
    expect(html).toContain('href="mailto:');
  });

  it('renders an action as a button when it has a handler', () => {
    const html = renderToStaticMarkup(
      <StateMessage variant="empty" text="None" action={{ label: 'Retry', onAction: () => {} }} />
    );
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Retry<\/button>/);
  });

  it('renders an action as a link when it has an address', () => {
    const html = renderToStaticMarkup(
      <StateMessage variant="error" text="Failed" action={{ label: 'Retry', href: '/poets' }} />
    );
    expect(html).toMatch(/<a[^>]*href="\/poets"[^>]*>Retry<\/a>/);
  });

  it('gives the support link one danger color class', () => {
    const html = renderToStaticMarkup(<StateMessage variant="error" text="Failed" locale="en" />);
    const link = /<a[^>]*href="mailto:[^"]*"[^>]*class="([^"]*)"/.exec(html)?.[1] ?? '';
    expect(link.split(' ').filter((name) => name === 'text-danger')).toHaveLength(1);
  });

  it('breaks a long word in the text and the detail instead of leaving the box', () => {
    const html = renderToStaticMarkup(
      <StateMessage variant="empty" text="Long text" detail="Long detail" />
    );
    expect(html).toMatch(/<p class="[^"]*\bwrap-anywhere\b[^"]*">Long text<\/p>/);
    expect(html).toMatch(/<p class="[^"]*\bwrap-anywhere\b[^"]*">Long detail<\/p>/);
  });

  it('accepts a node as the text', () => {
    const html = renderToStaticMarkup(
      <StateMessage variant="empty" text={<bdi lang="ar">حب</bdi>} />
    );
    expect(html).toContain('<bdi lang="ar">حب</bdi>');
  });

  it('breaks the support line so the address stays inside the box', () => {
    const html = renderToStaticMarkup(<StateMessage variant="error" text="Failed" />);
    expect(html).toMatch(/<p class="[^"]*\bwrap-anywhere\b[^"]*">[^<]*<a href="mailto:/);
  });
});

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MessagesProvider } from '@/lib/i18n/messages-context';

import {
  openShareSheet,
  SelectedVersesShareButton,
  ShareButton,
  ShareImageRow,
  type VerseImageState,
} from './share';

const html = renderToStaticMarkup(<ShareButton title="Share" text="Body" path="/poems/Abcd" />);

describe('ShareSheet', () => {
  it('sets the sheet title above its rows with the subheading token', () => {
    expect(html).toMatch(/<h2[^>]*class="[^"]*text-subheading[^"]*"[^>]*>Share<\/h2>/);
  });

  it('draws no grabber, since the sheet cannot be dragged', () => {
    expect(html).not.toContain('h-1.5 w-9 rounded-full');
  });

  it('rounds and lifts the sheet with tokens', () => {
    const dialog = /<dialog[^>]*class="([^"]*)"/.exec(html)?.[1] ?? '';
    expect(dialog).toContain('rounded-t-sheet');
    expect(dialog).toContain('shadow-overlay');
    expect(dialog).toContain('backdrop:bg-overlay');
    expect(dialog).not.toContain('rounded-t-3xl');
  });

  it('focuses the sheet itself on open, so the close button shows no focus ring', () => {
    const dialog = /<dialog[^>]*>/.exec(html)?.[0] ?? '';
    expect(dialog).toContain('tabindex="-1"');
    expect(dialog).toMatch(/class="[^"]*\boutline-hidden\b/);
    const calls: string[] = [];
    const sheet = {
      showModal: () => calls.push('showModal'),
      focus: () => calls.push('focus'),
    } as unknown as HTMLDialogElement;
    openShareSheet(sheet);
    expect(calls).toEqual(['showModal', 'focus']);
  });

  it('draws every network row as a 48 px subtle button', () => {
    const rows = [...html.matchAll(/<li><a [^>]*class="([^"]*)"/g)].map((match) => match[1] ?? '');
    expect(rows).toHaveLength(4);
    for (const classes of rows) expect(classes).toContain('h-control-lg');
  });
});

describe('SelectedVersesShareButton', () => {
  it('floats a labelled share button at the given height that opens the sheet', () => {
    const button = renderToStaticMarkup(
      <MessagesProvider locale="en">
        <SelectedVersesShareButton top={120} onShare={() => {}} />
      </MessagesProvider>
    );
    expect(button).toMatch(/<button[^>]*aria-haspopup="dialog"/);
    expect(button).toContain('top:120px');
    expect(button).toContain('absolute');
  });
});

describe('ShareImageRow', () => {
  const render = (verseImage: VerseImageState) =>
    renderToStaticMarkup(
      <MessagesProvider locale="en">
        <ShareImageRow verseImage={verseImage} />
      </MessagesProvider>
    );

  it('names the row by its visible text once the image failed', () => {
    const failed = render({ kind: 'failed' });
    expect(failed).toContain('Could not create the image');
    expect(failed).not.toContain('aria-label');
  });

  it('keeps the full name while the image is ready or drawing', () => {
    expect(render({ kind: 'drawing' })).toContain('aria-label="Share as an image"');
  });

  it('keeps the unavailable row focusable so a screen reader can read it', () => {
    const failed = render({ kind: 'failed' });
    expect(failed).toContain('aria-disabled="true"');
    expect(failed).not.toMatch(/<button[^>]*\sdisabled=/);
  });

  it('marks the row busy while the image draws', () => {
    expect(render({ kind: 'drawing' })).toContain('aria-busy="true"');
    expect(render({ kind: 'failed' })).not.toContain('aria-busy="true"');
  });

  it('announces the failure in a status region', () => {
    expect(render({ kind: 'failed' })).toMatch(
      /<p[^>]*role="status"[^>]*>Could not create the image<\/p>/
    );
    expect(render({ kind: 'drawing' })).toMatch(/<p[^>]*role="status"[^>]*><\/p>/);
  });
});

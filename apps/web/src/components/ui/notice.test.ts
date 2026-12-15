import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { noticeVariants } from './notice';

describe('noticeVariants', () => {
  it('frames a message in the control radius with caption text', () => {
    const classes = noticeVariants({ tone: 'danger' }).split(' ');
    expect(classes).toEqual(
      expect.arrayContaining(['rounded-md', 'border', 'px-4', 'py-3', 'text-caption'])
    );
  });

  it('colors a failure in the danger token', () => {
    const classes = noticeVariants({ tone: 'danger' }).split(' ');
    expect(classes).toEqual(expect.arrayContaining(['border-danger', 'text-danger']));
  });

  it('outlines a one-time message, such as a new key, in the highlight token', () => {
    const classes = noticeVariants({ tone: 'highlight' }).split(' ');
    expect(classes).toEqual(expect.arrayContaining(['border-highlight', 'text-text']));
  });

  it('is the only framed message outside the state message', () => {
    const root = new URL('../..', import.meta.url).pathname;
    const files = (readdirSync(root, { recursive: true }) as string[]).filter(
      (file) =>
        /\.(astro|tsx)$/.test(file) &&
        !file.includes('.test.') &&
        !file.startsWith('components/ui/')
    );
    const offenders = files.filter((file) =>
      /border border-(?:danger|highlight)\b/.test(readFileSync(join(root, file), 'utf8'))
    );
    expect(offenders).toEqual([]);
  });
});

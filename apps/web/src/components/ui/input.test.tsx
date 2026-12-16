import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Input, inputVariants } from './input';

function idOf(html: string, attribute: 'for' | 'id'): string | undefined {
  return new RegExp(`${attribute}="([^"]+)"`).exec(html)?.[1];
}

describe('Input', () => {
  it('ties a visible label to the field', () => {
    const html = renderToStaticMarkup(<Input label="Poet name" />);
    expect(html).toContain('>Poet name</label>');
    expect(idOf(html, 'for')).toBeDefined();
    expect(idOf(html, 'for')).toBe(idOf(html.slice(html.indexOf('<input')), 'id'));
  });

  it('keeps a hidden label for screen readers', () => {
    const html = renderToStaticMarkup(<Input label="Search" labelHidden />);
    expect(html).toMatch(/<label[^>]*class="[^"]*sr-only/);
  });

  it('uses the id it is given', () => {
    const html = renderToStaticMarkup(<Input label="Search" id="q" />);
    expect(html).toContain('for="q"');
    expect(html).toContain('id="q"');
  });
});

describe('inputVariants', () => {
  it('defaults to the 48 px boxed field with the focus ring', () => {
    const classes = inputVariants();
    expect(classes).toContain('h-control-lg');
    expect(classes).toContain('focus-ring');
  });

  it('offers one field height, the 48 px size', () => {
    const source = readFileSync(join(import.meta.dirname, 'input.tsx'), 'utf8');
    expect(source).not.toContain("md: 'h-control-md'");
  });

  it('draws the underline field with a border focus and no fill or shadow', () => {
    const classes = inputVariants({ variant: 'underline' });
    expect(classes).toContain('border-b');
    expect(classes).toContain('focus-visible:border-text');
    expect(classes).not.toMatch(/focus[^ ]*:(shadow|bg-)/);
  });

  it('thickens the underline to 2 px on focus, so the focus mark reads like the 2 px ring elsewhere', () => {
    expect(inputVariants({ variant: 'underline' })).toContain('focus-visible:border-b-2');
  });

  it('ends a placeholder that does not fit with an ellipsis, in both fields', () => {
    expect(inputVariants()).toContain('text-ellipsis');
    expect(inputVariants({ variant: 'underline' })).toContain('text-ellipsis');
  });

  it('draws both fields with the strong border, so the boundary reaches 3:1', () => {
    expect(inputVariants()).toContain('border-border-strong');
    expect(inputVariants({ variant: 'underline' })).toContain('border-border-strong');
  });

  it('draws the disabled state like buttonVariants: half opacity and no pointer events', () => {
    const classes = inputVariants();
    expect(classes).toContain('disabled:pointer-events-none');
    expect(classes).toContain('disabled:opacity-50');
    expect(classes).not.toContain('cursor-not-allowed');
  });
});

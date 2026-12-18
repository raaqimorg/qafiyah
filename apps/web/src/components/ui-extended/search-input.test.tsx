import { readFileSync } from 'node:fs';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  SEARCH_FIELD,
  SEARCH_INPUT_ATTRIBUTES,
  SearchInput,
  textTypedBeforeHydration,
} from './search-input';

describe('SearchInput', () => {
  it('puts focus back in the field when the clear button removes itself', () => {
    const source = readFileSync(new URL('./search-input.tsx', import.meta.url), 'utf8');
    expect(source).toMatch(
      /onClick=\{\(\) => \{\s*onClearInput\(\);\s*inputRef\.current\?\.focus\(\);/
    );
    expect(source).toContain('ref={inputRef}');
  });

  it('draws no hover fill on the field buttons, so nothing covers the underline', () => {
    const html = renderToStaticMarkup(
      <SearchInput
        inputValue="x"
        validationError={null}
        searchLabel="Search"
        clearLabel="Clear"
        placeholder="Search"
        hasQueryToShow
        onInputChange={() => {}}
        onTextTypedBeforeHydration={() => {}}
        onInputBlur={() => {}}
        onClearInput={() => {}}
        onSearch={() => {}}
        onKeyDown={() => {}}
      />
    );
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(2);
    for (const button of buttons) expect(button).not.toContain('hover:bg-');
  });

  it('draws the focus ring inside the field buttons, so it clears the underline', () => {
    for (const button of [SEARCH_FIELD.start, SEARCH_FIELD.end]) {
      expect(button.split(' ')).toEqual(
        expect.arrayContaining(['focus-visible:ring-0', 'focus-visible:-outline-offset-4'])
      );
    }
  });

  it('draws the search and clear icons at one size and one stroke, with a ringed clear mark', () => {
    const html = renderToStaticMarkup(
      <SearchInput
        inputValue="x"
        validationError={null}
        searchLabel="ابحث"
        clearLabel="مسح"
        placeholder="ابحث"
        hasQueryToShow
        onInputChange={() => {}}
        onTextTypedBeforeHydration={() => {}}
        onInputBlur={() => {}}
        onClearInput={() => {}}
        onSearch={() => {}}
        onKeyDown={() => {}}
      />
    );
    const icons = [...html.matchAll(/<svg[^>]*class="([^"]*)"/g)].map((match) => match[1] ?? '');
    expect(icons).toHaveLength(2);
    expect(icons[0]).toContain('lucide-search');
    expect(icons[1]).toContain('lucide-circle-x');
    expect(icons.map((icon) => icon.match(/size-\S+/)?.[0])).toEqual([
      'size-(--icon-md)',
      'size-(--icon-md)',
    ]);
  });

  it('announces the validation message to screen readers', () => {
    const html = renderToStaticMarkup(
      <SearchInput
        inputValue=""
        validationError="البحث بالعربية فقط"
        searchLabel="ابحث"
        clearLabel="مسح"
        placeholder="ابحث"
        hasQueryToShow={false}
        onInputChange={() => {}}
        onTextTypedBeforeHydration={() => {}}
        onInputBlur={() => {}}
        onClearInput={() => {}}
        onSearch={() => {}}
        onKeyDown={() => {}}
      />
    );
    expect(html).toMatch(/<p[^>]*role="alert"[^>]*>البحث بالعربية فقط<\/p>/);
  });

  it('draws its error row, field, and buttons from the shared search field recipe', () => {
    const html = renderToStaticMarkup(
      <SearchInput
        inputValue="x"
        validationError={null}
        searchLabel="ابحث"
        clearLabel="مسح"
        placeholder="ابحث"
        hasQueryToShow
        onInputChange={() => {}}
        onTextTypedBeforeHydration={() => {}}
        onInputBlur={() => {}}
        onClearInput={() => {}}
        onSearch={() => {}}
        onKeyDown={() => {}}
      />
    );
    for (const part of [
      SEARCH_FIELD.errorRow,
      SEARCH_FIELD.input,
      SEARCH_FIELD.start,
      SEARCH_FIELD.end,
    ]) {
      expect(html).toContain(part.replaceAll('&', '&amp;'));
    }
  });

  const render = (validationError: string | null) =>
    renderToStaticMarkup(
      <SearchInput
        inputValue=""
        validationError={validationError}
        searchLabel="ابحث"
        clearLabel="مسح"
        placeholder="ابحث"
        hasQueryToShow={false}
        onInputChange={() => {}}
        onTextTypedBeforeHydration={() => {}}
        onInputBlur={() => {}}
        onClearInput={() => {}}
        onSearch={() => {}}
        onKeyDown={() => {}}
      />
    );

  it('ties the error text to the input with aria-describedby', () => {
    const html = render('البحث بالعربية فقط');
    const errorId =
      /<p[^>]*id="([^"]+)"[^>]*role="alert"|<p[^>]*role="alert"[^>]*id="([^"]+)"/.exec(html);
    const id = errorId?.[1] ?? errorId?.[2];
    expect(id).toBeDefined();
    expect(html).toMatch(new RegExp(`<input[^>]*aria-describedby="${id}"`));
  });

  it('leaves aria-describedby off while there is no error', () => {
    expect(render(null)).not.toContain('aria-describedby');
  });

  it('keeps no tabindex on wrappers or the alert, and lets the input take its natural tab stop', () => {
    expect(render('خطأ')).not.toContain('tabindex');
  });

  it('describes the field as a search field once, without the non-standard autosave attribute', () => {
    expect(SEARCH_INPUT_ATTRIBUTES).toMatchObject({ type: 'search', inputMode: 'search' });
    expect(Object.keys(SEARCH_INPUT_ATTRIBUTES)).not.toContain('autoSave');
    const html = render(null);
    expect(html).toContain('type="search"');
    expect(html).toContain('inputMode="search"');
    expect(html).not.toContain('autoSave');
    expect(html).not.toContain('autosave');
  });

  it('hides the WebKit clear button, since the field draws its own', () => {
    expect(SEARCH_FIELD.input).toContain('[&::-webkit-search-cancel-button]:hidden');
  });
});

describe('SEARCH_FIELD error row', () => {
  it('keeps one line of the error text free while there is no error, so the field never moves', () => {
    const row = SEARCH_FIELD.errorRow.split(' ');
    expect(row).toEqual(expect.arrayContaining(['min-h-lh', 'text-micro', 'md:text-caption']));
    expect(row).not.toContain('h-4');
    expect(row).not.toContain('min-h-4');
  });

  it('frees the end padding while the placeholder shows, since the clear button only appears with text', () => {
    expect(SEARCH_FIELD.input.split(' ')).toContain('placeholder-shown:pe-2');
  });

  it('keeps text typed into the field before hydration', () => {
    expect(textTypedBeforeHydration('حب', '')).toBe('حب');
  });

  it('leaves the state alone when the field still shows it', () => {
    expect(textTypedBeforeHydration('حب', 'حب')).toBeNull();
  });

  it('keeps the query from the address when nothing was typed before hydration', () => {
    expect(textTypedBeforeHydration('', 'حب')).toBeNull();
  });
});

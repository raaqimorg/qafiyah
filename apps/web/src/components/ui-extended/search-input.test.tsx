import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SEARCH_FIELD, SearchInput } from './search-input';

describe('SearchInput', () => {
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
      expect(html).toContain(part);
    }
  });
});

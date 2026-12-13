import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SearchInput } from './search-input';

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
});

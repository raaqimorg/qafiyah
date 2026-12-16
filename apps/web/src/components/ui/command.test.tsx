import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Command, CommandInput } from './command';

describe('CommandInput', () => {
  it('turns off capitals, autocorrect, and spell check, since it filters a list of names', () => {
    const html = renderToStaticMarkup(
      <Command>
        <CommandInput placeholder="x" />
      </Command>
    );
    const input = /<input[^>]*>/.exec(html)?.[0] ?? '';
    expect(input).toContain('autoCapitalize="off"');
    expect(input).toContain('autoCorrect="off"');
    expect(input).toContain('spellCheck="false"');
  });
});

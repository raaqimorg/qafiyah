import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join(import.meta.dirname, 'index.astro'), 'utf8');

describe('account page', () => {
  it('lines the email up under the name in both directions and cuts a long one at its end', () => {
    expect(source).toMatch(/<p class="[^"]*\brtl:text-end\b[^"]*" dir="ltr">\s*\{user\.email\}/);
    expect(source).not.toMatch(
      /<p class="[^"]*(?<!rtl:)\btext-end\b[^"]*" dir="ltr">\s*\{user\.email\}/
    );
  });

  it('names the plan in the page language instead of showing its slug', () => {
    expect(source).toContain('{text.planName(summary.plan)}');
  });

  it('rounds the avatar itself, since the avatar does not clip its children', () => {
    expect(source).toMatch(/<img[^>]*class="[^"]*\brounded-full\b/);
  });

  it('takes the avatar initial from the shared function, with the email as the fallback', () => {
    expect(source).toContain('getInitial(user, user.email)');
    expect(source).not.toContain('.trim().charAt(0)');
  });

  it('copies the new API key through the shared copy script, with no copy code of its own', () => {
    expect(source).toContain(
      "import CopyButtonScript from '@/components/copy-button-script.astro'"
    );
    expect(source).toContain('data-copy={newApiKey}');
    expect(source).not.toContain('navigator.clipboard');
  });

  it('draws sign out and revoke with a tone, not a color override', () => {
    expect(source).toContain("tone: 'muted'");
    expect(source).toContain("tone: 'danger'");
    expect(source).not.toMatch(/'text-caption text-(text-muted|danger)/);
  });

  it('keeps no wrapper around the create form', () => {
    expect(source).not.toContain('flex flex-col items-start gap-3');
  });

  it('gives each revoke button a name with its API key prefix', () => {
    expect(source).toContain('aria-label={text.revokeApiKey(apiKey.prefix)}');
  });

  it('asks in a dialog before it revokes an API key, opened by a click handler every browser runs', () => {
    expect(source).not.toMatch(/\bcommand(for)?=/);
    const opener = /<button\s[^>]*data-opens-dialog=[^>]*>/.exec(source)?.[0] ?? '';
    expect(opener).toContain('type="button"');
    expect(opener).toContain('data-opens-dialog={`revoke-${apiKey.id}`}');
    expect(source).toMatch(/<script>[\s\S]*data-opens-dialog[\s\S]*showModal\(\)[\s\S]*<\/script>/);
    const dialog =
      /<dialog\s[^>]*id=\{`revoke-\$\{apiKey\.id\}`\}[\s\S]*?<\/dialog>/.exec(source)?.[0] ?? '';
    expect(dialog).toContain('aria-labelledby={`revoke-${apiKey.id}-title`}');
    expect(dialog).toContain('{text.revokeApiKeyTitle(apiKey.prefix)}');
    expect(dialog).toContain('{text.revokeWarning}');
    expect(dialog).toContain('<input type="hidden" name="action" value="revoke" />');
  });

  it('puts focus on cancel when the revoke dialog opens, and cancel closes it with no script', () => {
    const cancel = /<button\s[^>]*formmethod="dialog"[^>]*>/.exec(source)?.[0] ?? '';
    expect(cancel).toContain('autofocus');
    expect(cancel).toContain('formnovalidate');
  });

  it('takes the docs address from the shared constant', () => {
    expect(source).toContain("from '@/components/prose/developer-docs'");
    expect(source).not.toContain('API_V1_PREFIX}/docs');
  });

  it('names the focusable new key as a region', () => {
    expect(source).toMatch(/<code[^>]*role="region"[^>]*aria-label=\{text\.newApiKeyLabel\}/s);
  });
  it('lets the header wrap and shows the whole name and email instead of cutting them', () => {
    expect(source).toMatch(/<header class="[^"]*\bflex-wrap\b/);
    const heading = source.match(/<h1 class=\{cn\(HEADING\.group, '([^']*)'\)\}/)?.[1] ?? '';
    expect(heading).toContain('wrap-anywhere');
    expect(source).not.toContain('truncate-ink');
  });

  it('wraps the new key box so a long failure label drops below the key', () => {
    expect(source).toMatch(/<div class="flex flex-wrap items-center gap-2">\s*<code/);
    expect(source).toMatch(/PROSE\.code, 'min-w-0 flex-1 basis-48'/);
  });

  it('wraps a key row and breaks a long prefix', () => {
    expect(source).toMatch(/cn\(LIST_ROW, 'flex-wrap first:pt-0'\)/);
    expect(source).toMatch(/<code class="min-w-0 wrap-anywhere font-mono/);
  });

  it('lets the keys heading and the plan badge wrap', () => {
    expect(source).toMatch(
      /<div class="flex flex-wrap items-center justify-between[^"]*">\s*<h2 id="api-keys-title"/
    );
  });
});

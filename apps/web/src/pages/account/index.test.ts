import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join(import.meta.dirname, 'index.astro'), 'utf8');

describe('account page', () => {
  it('lines the email up under the name in both directions and cuts a long one at its end', () => {
    expect(source).toMatch(/<p class="[^"]*\brtl:text-end\b[^"]*" dir="ltr">\s*\{viewer\.email\}/);
    expect(source).not.toMatch(
      /<p class="[^"]*(?<!rtl:)\btext-end\b[^"]*" dir="ltr">\s*\{viewer\.email\}/
    );
  });

  it('names the plan in the page language instead of showing its slug', () => {
    expect(source).toContain('{text.planName(account.plan)}');
  });

  it('rounds the profile photo itself, since the avatar does not clip its children', () => {
    expect(source).toMatch(/<img[^>]*class="[^"]*\brounded-full\b/);
  });

  it('takes the avatar initial from the shared function, with the email as the fallback', () => {
    expect(source).toContain('initialOf(viewer, viewer.email)');
    expect(source).not.toContain('.trim().charAt(0)');
  });

  it('copies the new key through the shared copy script, with no script of its own', () => {
    expect(source).toContain("import VerseCopy from '@/components/feelings/verse-copy.astro'");
    expect(source).toContain('data-copy={created}');
    expect(source).not.toContain('<script');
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

  it('gives each revoke button a name with its key prefix', () => {
    expect(source).toContain('aria-label={text.revokeKey(key.prefix)}');
  });

  it('takes the docs address from the shared constant', () => {
    expect(source).toContain("from '@/lib/constants/developer-docs'");
    expect(source).not.toContain('API_V1_PREFIX}/docs');
  });

  it('names the focusable new key as a region', () => {
    expect(source).toMatch(/<code[^>]*role="region"[^>]*aria-label=\{text\.newKeyLabel\}/s);
  });
});

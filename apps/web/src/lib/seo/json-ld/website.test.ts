import { describe, expect, it } from 'vitest';

import { SITE_URL } from '@/lib/constants/config';

import { websiteNode, websiteRef } from './website';

describe('websiteNode', () => {
  it('embeds a full Organization publisher, including logo (upgrade: previously used a name/url-only ref)', () => {
    const node = websiteNode();
    expect(node['@type']).toBe('WebSite');
    expect(node.publisher['@type']).toBe('Organization');
    expect(node.publisher.logo['@type']).toBe('ImageObject');
    expect(node.potentialAction['@type']).toBe('SearchAction');
  });

  it('describes the Arabic home in Arabic', () => {
    const node = websiteNode();
    expect(node.name).toBe('قافية');
    expect(node.alternateName).toEqual(['مرجع الشعر العربي', 'Qafiyah']);
    expect(node.inLanguage).toBe('ar');
    expect(node.publisher.name).toBe('قافية');
    expect(node.potentialAction.target).toBe(`${SITE_URL}/?q={search_term_string}`);
  });

  it('keeps one site name on the English home and describes it in English', () => {
    const node = websiteNode('en');
    expect(node['@id']).toBe(`${SITE_URL}/#website`);
    expect(node.name).toBe('قافية');
    expect(node.alternateName).toEqual(['مرجع الشعر العربي', 'Qafiyah']);
    expect(node.inLanguage).toBe('en');
    expect(node.publisher.name).toBe('قافية');
    expect(node.potentialAction.target).toBe(`${SITE_URL}/en?q={search_term_string}`);
  });
});

describe('websiteRef', () => {
  it('is a lite reference without @context', () => {
    const ref = websiteRef();
    expect('@context' in ref).toBe(false);
    expect(ref['@type']).toBe('WebSite');
  });
});

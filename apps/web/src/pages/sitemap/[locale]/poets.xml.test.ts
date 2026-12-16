import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server/published-locales', () => ({ publishedLocales: vi.fn(async () => ['en']) }));
vi.mock('@/lib/server/poets', () => ({
  getPoetSlugsPage: vi.fn(async () => ({
    slugs: [
      { slug: 'lVoU', hasAvatar: true },
      { slug: 'oNbs', hasAvatar: false },
    ],
    nextCursor: null,
  })),
}));

import { SITE_URL } from '@/lib/constants/config';
import { poetAvatarUrl } from '@/lib/urls';
import { fakeContext } from '@/test/context';

import { GET } from './poets.xml';

describe('GET /sitemap/en/poets.xml', () => {
  it('lists each poet with the avatar the Arabic sitemap lists', async () => {
    const text = await (await GET(fakeContext({ params: { locale: 'en' } }))).text();
    expect(text).toContain(`<loc>${SITE_URL}/en/poets/lVoU</loc>`);
    expect(text).toContain(`<image:loc>${poetAvatarUrl('lVoU')}</image:loc>`);
    expect(text).toContain(`<loc>${SITE_URL}/en/poets/oNbs</loc>`);
    expect(text).not.toContain(poetAvatarUrl('oNbs'));
  });
});

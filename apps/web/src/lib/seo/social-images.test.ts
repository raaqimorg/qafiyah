import { describe, expect, it } from 'vitest';

import { DEFAULT_SOCIAL_IMAGES, LOGO_SOCIAL_IMAGE } from '@/lib/seo/site';

import { poetAvatarImage, chooseSocialImages } from './social-images';

const poet = { name: 'مارية الرفاعي', slug: 'ZUqh' };

describe('poetAvatarImage', () => {
  it('points at the CDN avatar, named after the poet, when the poet has one', () => {
    expect(poetAvatarImage({ ...poet, hasAvatar: true })).toEqual({
      url: 'https://cdn.qafiyah.com/poets/ZUqh/avatar.webp',
      alt: 'مارية الرفاعي',
      mimeType: 'image/webp',
    });
  });

  it('omits dimensions so scrapers measure the varying avatar sizes', () => {
    const image = poetAvatarImage({ ...poet, hasAvatar: true });
    expect(image?.width).toBeUndefined();
    expect(image?.height).toBeUndefined();
  });

  it('gives no image when the poet has no avatar', () => {
    expect(poetAvatarImage({ ...poet, hasAvatar: false })).toBeUndefined();
  });
});

describe('chooseSocialImages', () => {
  it('shows the open graph banner outside twitter and the square logo on twitter by default', () => {
    expect(chooseSocialImages(undefined, 'ar')).toEqual({
      openGraph: DEFAULT_SOCIAL_IMAGES.ar,
      twitter: LOGO_SOCIAL_IMAGE,
    });
  });

  it('shows the English open graph banner on English pages', () => {
    expect(chooseSocialImages(undefined, 'en').openGraph).toEqual(DEFAULT_SOCIAL_IMAGES.en);
    expect(DEFAULT_SOCIAL_IMAGES.en.url).not.toBe(DEFAULT_SOCIAL_IMAGES.ar.url);
  });

  it('uses a page image on both when the page has one', () => {
    const avatar = poetAvatarImage({ ...poet, hasAvatar: true });
    expect(chooseSocialImages(avatar, 'en')).toEqual({ openGraph: avatar, twitter: avatar });
  });
});

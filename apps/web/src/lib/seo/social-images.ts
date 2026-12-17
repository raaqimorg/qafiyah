import {
  DEFAULT_SOCIAL_IMAGES,
  LOGO_SOCIAL_IMAGE,
  POET_AVATAR_MIME_TYPE,
  type SocialImage,
} from '@/lib/seo/site';
import { poetAvatarUrl } from '@/lib/urls';

import type { PoetRef } from '@/lib/api/schema-types';
import type { Locale } from '@qafiyah/config';

export function poetAvatarImage(
  poet: Pick<PoetRef, 'slug' | 'name' | 'hasAvatar'>
): SocialImage | undefined {
  return poet.hasAvatar
    ? { url: poetAvatarUrl(poet.slug), alt: poet.name, mimeType: POET_AVATAR_MIME_TYPE }
    : undefined;
}

export function chooseSocialImages(
  pageImage: SocialImage | undefined,
  locale: Locale
): {
  readonly openGraph: SocialImage;
  readonly twitter: SocialImage;
} {
  return {
    openGraph: pageImage ?? DEFAULT_SOCIAL_IMAGES[locale],
    twitter: pageImage ?? LOGO_SOCIAL_IMAGE,
  };
}

import {
  DEFAULT_SOCIAL_IMAGE,
  LOGO_SOCIAL_IMAGE,
  POET_AVATAR_MIME_TYPE,
  type SocialImage,
} from '@/lib/seo/site';
import { poetAvatarUrl } from '@/lib/urls';

import type { PoetRef } from '@/lib/api/schema-types';

export function poetAvatarImage(
  poet: Pick<PoetRef, 'slug' | 'name' | 'hasAvatar'>
): SocialImage | undefined {
  return poet.hasAvatar
    ? { url: poetAvatarUrl(poet.slug), alt: poet.name, mimeType: POET_AVATAR_MIME_TYPE }
    : undefined;
}

export function resolveSocialImages(pageImage: SocialImage | undefined): {
  readonly openGraph: SocialImage;
  readonly twitter: SocialImage;
} {
  return {
    openGraph: pageImage ?? DEFAULT_SOCIAL_IMAGE,
    twitter: pageImage ?? LOGO_SOCIAL_IMAGE,
  };
}

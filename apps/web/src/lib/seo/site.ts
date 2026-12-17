import appleTouchIcon from '@/assets/images/apple-touch-icon.png';
import wordmarkUrl from '@/assets/images/logo.svg?url';
import openGraphImageEn from '@/assets/images/open-graph-en.png';
import openGraphImage from '@/assets/images/open-graph.png';
import organizationLogo from '@/assets/images/organization-logo.png';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

export const SITE_NAME_AR = 'قافية';
export const SITE_NAME_EN = 'Qafiyah';

export const SITE_LOGO_PATH = organizationLogo.src;
export const SITE_WORDMARK_PATH = wordmarkUrl;
export const APPLE_TOUCH_ICON_PATH = appleTouchIcon.src;

export const SITE_TAGLINE_AR = 'مرجع الشعر العربي';
const SITE_TITLE = `${SITE_NAME_AR} | ${SITE_TAGLINE_AR}`;

export type SocialImage = {
  readonly url: string;
  readonly alt: string;
  readonly mimeType: string;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
};

export const DEFAULT_SOCIAL_IMAGES = {
  ar: {
    url: openGraphImage.src,
    alt: SITE_TITLE,
    mimeType: 'image/png',
    width: 1200,
    height: 630,
  },
  en: {
    url: openGraphImageEn.src,
    alt: SITE_NAME_EN,
    mimeType: 'image/png',
    width: 1200,
    height: 630,
  },
} as const satisfies Record<Locale, SocialImage>;

export const LOGO_SOCIAL_IMAGE = {
  url: SITE_LOGO_PATH,
  alt: SITE_TITLE,
  mimeType: 'image/png',
  width: 512,
  height: 512,
} as const satisfies SocialImage;

export const POET_AVATAR_MIME_TYPE = 'image/webp';

export const SITE_DESCRIPTION =
  'نعنى بجمع شعر العرب، فحفظه من حفظ كتاب الله، كما قال ابن عباس: الشعر ديوان العرب، فإذا خفي علينا الحرف من القرآن، رجعنا إلى ديوانهم فالتمسناه فيه';
export const SITE_THEME_COLOR_HEX = '#f8f6f3';
export const SITE_THEME_COLOR_DARK_HEX = '#0c0b09';
export const SCHEMA_ORG_CONTEXT = 'https://schema.org';

export const X_USER_ID = '2063826482560974848';

export const ORIGINAL_POEM_LOCALE = DEFAULT_LOCALE;

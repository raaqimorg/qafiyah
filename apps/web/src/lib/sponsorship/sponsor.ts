import appExample from '@/assets/images/sponsorship/app.png';
import bookstoreExample from '@/assets/images/sponsorship/bookstore.png';
import channelExample from '@/assets/images/sponsorship/channel.png';
import courseExample from '@/assets/images/sponsorship/course.png';
import newsletterExample from '@/assets/images/sponsorship/newsletter.png';
import perfumeExample from '@/assets/images/sponsorship/perfume.png';
import podcastExample from '@/assets/images/sponsorship/podcast.png';
import publisherExample from '@/assets/images/sponsorship/publisher.png';
import shopExample from '@/assets/images/sponsorship/shop.png';
import websiteExample from '@/assets/images/sponsorship/website.png';

import type { TranslatedLocale } from '@/lib/i18n/locales';

export type ImageSponsor = {
  readonly name: string;
  readonly image: string;
  readonly url: string;
};

type SponsorText = {
  readonly name: string;
  readonly line: string;
  readonly action: string;
};

export type TextSponsor = SponsorText & {
  readonly logo: string;
  readonly url: string;
  readonly translations?: Readonly<Partial<Record<TranslatedLocale, SponsorText>>>;
};

export const GITHUB_SPONSORS_URL = 'https://github.com/sponsors/raaqimorg';

export const BANNER_IMAGE_SIZE = { width: 992, height: 40 } as const;

const WIRDY_LOGO = `<g fill="currentColor"><circle cx="32.00" cy="10.50" r="6.4"/><circle cx="42.75" cy="13.38" r="6.4"/><circle cx="50.62" cy="21.25" r="6.4"/><circle cx="53.50" cy="32.00" r="6.4"/><circle cx="50.62" cy="42.75" r="6.4"/><circle cx="42.75" cy="50.62" r="6.4"/><circle cx="32.00" cy="53.50" r="6.4"/><circle cx="21.25" cy="50.62" r="6.4"/><circle cx="13.38" cy="42.75" r="6.4"/><circle cx="10.50" cy="32.00" r="6.4"/><circle cx="13.38" cy="21.25" r="6.4"/><circle cx="21.25" cy="13.38" r="6.4"/></g><circle cx="32" cy="32" r="12.5" fill="currentColor" fill-opacity="0.4"/>`;

export const CURRENT_SPONSOR: ImageSponsor | TextSponsor | undefined = {
  name: 'وِردي',
  line: 'أذكار صحيحة مخرّجة',
  action: 'زوروه',
  logo: WIRDY_LOGO,
  url: 'https://wirdy.site/qafiyah',
  translations: {
    en: { name: 'Wirdy', line: 'sourced adhkar', action: 'Visit' },
  },
};

export const EXAMPLE_SPONSORS: readonly ImageSponsor[] = [
  {
    name: 'دار المثال للنشر',
    image: publisherExample.src,
    url: 'https://example.com',
  },
  {
    name: 'بودكاست المثال',
    image: podcastExample.src,
    url: 'https://example.com',
  },
  { name: 'قناة المثال', image: channelExample.src, url: 'https://example.com' },
  { name: 'موقع المثال', image: websiteExample.src, url: 'https://example.com' },
  { name: 'تطبيق المثال', image: appExample.src, url: 'https://example.com' },
  {
    name: 'مكتبة المثال',
    image: bookstoreExample.src,
    url: 'https://example.com',
  },
  { name: 'دورة المثال', image: courseExample.src, url: 'https://example.com' },
  { name: 'متجر المثال', image: shopExample.src, url: 'https://example.com' },
  {
    name: 'نشرة المثال',
    image: newsletterExample.src,
    url: 'https://example.com',
  },
  { name: 'عطور المثال', image: perfumeExample.src, url: 'https://example.com' },
];

export const EXAMPLE_POEM = {
  title: 'قفا نبك من ذكرى حبيب ومنزل',
  poet: 'امرؤ القيس',
  verses: [
    ['قِفا نَبكِ مِن ذكرَى حبيبٍ وَّمنزِلِ', 'بِسَقطِ اللِّوى بينَ الدَّخولِ فحَوْمَلِ'],
    ['فتُوضِحَ فالمِقراةِ لم يَعفُ رسمُها', 'لما نسجَتْها مِن جَنوبٍ وَّشَمْألِ'],
  ],
} as const;

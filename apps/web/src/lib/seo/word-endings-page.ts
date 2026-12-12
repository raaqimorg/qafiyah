import { formatArabicCount } from '@/lib/arabic';
import { SITE_URL } from '@/lib/constants/config';
import { SITE_NAME_AR } from '@/lib/constants/site-meta';
import { WORDS_NOUN_FORMS } from '@/lib/constants/taxonomy-data';
import {
  type BreadcrumbItem,
  buildBreadcrumbList,
  type BreadcrumbListDoc,
} from '@/lib/seo/json-ld/breadcrumb-list';
import { collectionPageNode, type CollectionPageDoc } from '@/lib/seo/json-ld/collection-page';
import { buildItemList } from '@/lib/seo/json-ld/item-list';
import { buildThingRef, type CollectionPageRef } from '@/lib/seo/json-ld/thing-ref';
import { websiteRef } from '@/lib/seo/json-ld/website';
import { sanitizeMetaText, withBrand } from '@/lib/seo/meta-text';
import { wordEndingUrl } from '@/lib/urls';

import type { WordEnding, WordEndingRow, WordEndingWordsPage } from '@/lib/server/word-endings';

export const LETTER_NAMES: Readonly<Record<string, string>> = {
  ء: 'الهمزة',
  آ: 'الألف الممدودة',
  أ: 'الهمزة على الألف',
  ؤ: 'الهمزة على الواو',
  إ: 'الهمزة تحت الألف',
  ئ: 'الهمزة على الياء',
  ا: 'الألف',
  ب: 'الباء',
  ة: 'التاء المربوطة',
  ت: 'التاء',
  ث: 'الثاء',
  ج: 'الجيم',
  ح: 'الحاء',
  خ: 'الخاء',
  د: 'الدال',
  ذ: 'الذال',
  ر: 'الراء',
  ز: 'الزاي',
  س: 'السين',
  ش: 'الشين',
  ص: 'الصاد',
  ض: 'الضاد',
  ط: 'الطاء',
  ظ: 'الظاء',
  ع: 'العين',
  غ: 'الغين',
  ف: 'الفاء',
  ق: 'القاف',
  ك: 'الكاف',
  ل: 'اللام',
  م: 'الميم',
  ن: 'النون',
  ه: 'الهاء',
  و: 'الواو',
  ى: 'الألف المقصورة',
  ي: 'الياء',
};

const INDEX_HEADING = 'كلمات تنتهي بحرف';
const INDEX_DESCRIPTION =
  'كلمات الشعر العربي مرتبة بحسب حروفها الأخيرة: اختر حرفا لتتصفح الكلمات التي تنتهي به، ثم ضيق البحث إلى حرفين وثلاثة وأربعة.';
const FIRST_WORDS = 5;

export type WordEndingsSeo = {
  readonly title: string;
  readonly description: string;
  readonly jsonLd: readonly [CollectionPageDoc<CollectionPageRef>, BreadcrumbListDoc];
};

export type WordEndingSeo = WordEndingsSeo & { readonly crumbItems: readonly BreadcrumbItem[] };

const homeCrumb: BreadcrumbItem = { name: SITE_NAME_AR, path: '/' };
const indexCrumb: BreadcrumbItem = { name: 'الكلمات', path: wordEndingUrl() };

export function wordEndingLabel(ending: string): string {
  const letter = LETTER_NAMES[ending];
  return letter === undefined ? ending : `${letter} (${ending})`;
}

export function wordEndingHeading(ending: string): string {
  const letter = LETTER_NAMES[ending];
  return letter === undefined
    ? `كلمات تنتهي بـ ${ending}`
    : `كلمات تنتهي بحرف ${letter} (${ending})`;
}

const wordsLabel = (count: number): string =>
  formatArabicCount({ count, nounForms: WORDS_NOUN_FORMS });

const endingRefs = (endings: readonly WordEndingRow[]): readonly CollectionPageRef[] =>
  endings.map((item) =>
    buildThingRef({
      '@type': 'CollectionPage',
      name: wordEndingHeading(item.ending),
      url: `${SITE_URL}${wordEndingUrl(item.slug)}`,
    })
  );

export function buildWordEndingsIndexSeo(endings: readonly WordEndingRow[]): WordEndingsSeo {
  return {
    title: withBrand(INDEX_HEADING),
    description: INDEX_DESCRIPTION,
    jsonLd: [
      collectionPageNode({
        name: INDEX_HEADING,
        url: `${SITE_URL}${wordEndingUrl()}`,
        description: INDEX_DESCRIPTION,
        isPartOf: websiteRef(),
        mainEntity: buildItemList(endingRefs(endings)),
      }),
      buildBreadcrumbList([homeCrumb, indexCrumb]),
    ],
  };
}

export function buildWordEndingSeo(input: {
  readonly ending: WordEnding;
  readonly words: readonly WordEndingWordsPage['data'][number][];
  readonly cursor: string | undefined;
}): WordEndingSeo {
  const { ending, words, cursor } = input;
  const heading = wordEndingHeading(ending.ending);
  const count = wordsLabel(ending.wordsCount);
  const firstWords = words.slice(0, FIRST_WORDS).map((word) => sanitizeMetaText(word.word));
  const crumbItems: readonly BreadcrumbItem[] = [
    homeCrumb,
    indexCrumb,
    ...[...ending.shorter, ending].map((step) => ({
      name: step.ending,
      path: wordEndingUrl(step.slug),
    })),
  ];
  return {
    title: withBrand(heading),
    description: `${heading}: ${count} من كلمات الشعر العربي مرتبة بحسب ورودها في أواخر الأبيات، منها ${firstWords.join('، ')}.`,
    crumbItems,
    jsonLd: [
      collectionPageNode({
        name: heading,
        url: `${SITE_URL}${wordEndingUrl(ending.slug, cursor)}`,
        description: `${heading} (${count})`,
        isPartOf: websiteRef(),
        mainEntity: buildItemList(endingRefs(ending.longer)),
      }),
      buildBreadcrumbList(crumbItems),
    ],
  };
}

import type { CountKind } from './types';
import type { ArabicNounForms } from '@/lib/i18n/arabic-count';

export const COUNT_NOUN_FORMS = {
  eras: {
    singular: 'عصر',
    accusative: 'عصرا',
    dual: 'عصران',
    plural: 'عصور',
  },
  poemTypes: {
    singular: 'نوع',
    accusative: 'نوعا',
    dual: 'نوعان',
    plural: 'أنواع',
  },
  meters: {
    singular: 'بحر',
    accusative: 'بحرا',
    dual: 'بحران',
    plural: 'بحور',
  },
  themes: {
    singular: 'غرض',
    accusative: 'غرضا',
    dual: 'غرضان',
    plural: 'أغراض',
  },
  rhymes: {
    singular: 'قافية',
    accusative: 'قافية',
    dual: 'قافيتان',
    plural: 'قوافي',
  },
  collections: {
    singular: 'ديوان',
    accusative: 'ديوانا',
    dual: 'ديوانان',
    plural: 'دواوين',
  },
  poems: {
    singular: 'قصيدة',
    accusative: 'قصيدة',
    dual: 'قصيدتان',
    plural: 'قصائد',
  },
  words: {
    singular: 'كلمة',
    accusative: 'كلمة',
    dual: 'كلمتان',
    plural: 'كلمات',
  },
  verses: {
    singular: 'بيت',
    accusative: 'بيتا',
    dual: 'بيتان',
    plural: 'أبيات',
  },
  poets: {
    singular: 'شاعر',
    accusative: 'شاعرا',
    dual: 'شاعران',
    plural: 'شعراء',
  },
  letters: {
    singular: 'حرف',
    accusative: 'حرفا',
    dual: 'حرفان',
    plural: 'حروف',
  },
  requests: {
    singular: 'طلب',
    accusative: 'طلبا',
    dual: 'طلبان',
    plural: 'طلبات',
  },
  results: {
    singular: 'نتيجة',
    accusative: 'نتيجة',
    dual: 'نتيجتان',
    plural: 'نتائج',
  },
} as const satisfies Readonly<Record<CountKind, ArabicNounForms>>;

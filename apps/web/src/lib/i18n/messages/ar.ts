import { formatArabicNumber, toArabicDigits } from '@/lib/arabic';
import { countedNoun, formatArabicCount } from '@/lib/i18n/arabic-count';
import { LETTER_NAMES } from '@/lib/i18n/messages/letter-names';
import { SITE_DESCRIPTION, SITE_NAME_AR, SITE_TAGLINE_AR } from '@/lib/seo/site';

import { COUNT_NOUN_FORMS } from './ar-count-nouns';

import type {
  AccountText,
  Chrome,
  FeelingsText,
  Messages,
  PagesText,
  SearchResultsText,
  TermPageText,
  TermSample,
  TermSection,
  WordEndingsText,
} from './types';

const chrome = {
  skipToContent: 'تخط إلى المحتوى',
  mainMenu: 'القائمة الرئيسية',
  languages: { ar: 'العربية', en: 'الإنجليزية' },
  homeLabel: 'قافية - الرئيسة',
  menu: 'القائمة',
  nav: {
    home: 'الرئيسة',
    poets: 'الشعراء',
    feelings: 'المشاعر',
    themes: 'الأغراض',
    meters: 'البحور',
    rhymes: 'القوافي',
    words: 'الكلمات',
    collections: 'الدواوين',
  },
  breadcrumbs: 'مسار التصفح',
  sponsorAside: 'رعاية الموقع',
  sponsorSpace: 'مساحة لراع واحد',
  sponsorLearnMore: 'اعرف المزيد',
  opensInNewTab: 'يفتح في تبويب جديد',
  account: 'حسابي',
  randomPoem: 'قصيدة عشوائية',
  pagination: 'ترقيم الصفحات',
  nextPage: 'التالي',
  previousPage: 'السابق',
  clearAll: 'مسح الكل',
  searchIn: (label) => `ابحث في ${label}`,
  noMatches: 'لا نتائج مطابقة',
  clear: 'مسح',
  randomPoemFailed: 'تعذر التحميل، اضغط لإعادة المحاولة',
  footer: {
    label: 'روابط الموقع',
    links: 'روابط',
    theme: 'المظهر',
    themeSystem: 'تلقائي',
    themeLight: 'فاتح',
    themeDark: 'داكن',
    x: 'تويتر',
    telegram: 'تلقرام',
    github: 'قتهب',
    about: 'من نحن',
    sponsorship: 'الرعاية',
    developers: 'للمطورين',
    privacy: 'الخصوصية',
    terms: 'الشروط',
  },
} as const satisfies Chrome;

const ARCHIVE_TAIL = 'ضمن أرشيف قافية الشامل للشعر العربي.';

const poetsPart = (poets: readonly string[]) =>
  poets.length > 0 ? `، من شعرائه ${poets.join(' و')}` : '';
const samplePart = (sample: TermSample | undefined) =>
  sample ? `، منها «${sample.title}» نظمها ${sample.poet}` : '';

const terms = {
  meters: {
    titleLead: (name) => `بحر ${name}: قصائده وشعراؤه`,
    description: (name, poemsLabel, poets) =>
      `تصفح ${poemsLabel} على بحر ${name} على ${SITE_NAME_AR}${poetsPart(poets)}، ${ARCHIVE_TAIL}`,
    jsonLdName: (name) => `قصائد بحر ${name}`,
    jsonLdDescLead: (name) => `مجموعة قصائد على بحر ${name}`,
    heading: (name, poemsLabel) => `قصائد بحر ${name} (${poemsLabel})`,
    emptyText: 'لا توجد قصائد لهذا البحر.',
    indexTitle: 'بحور الشعر العربي',
    indexDescription: (known, termsLabel) =>
      `${termsLabel} في الشعر العربي، أبرزها ${[...known]
        .sort((a, b) => b.poemCount - a.poemCount)
        .slice(0, 6)
        .map((term) => term.name)
        .join('، ')}.`,
    indexJsonLdName: 'البحور الشعرية',
    indexJsonLdList: (termsLabel) =>
      `قائمة بجميع البحور الشعرية في موقع ${SITE_NAME_AR} - ${termsLabel}`,
    indexJsonLdItem: (name, poemsLabel) => `قصائد من بحر ${name} - ${poemsLabel}`,
    indexHeading: (termsLabel) => `جميع البحور (${termsLabel})`,
  },
  rhymes: {
    titleLead: (name) => `قصائد على روي ${name}`,
    description: (name, poemsLabel, _poets, sample) =>
      `تصفح ${poemsLabel} قافيتها ${name} على ${SITE_NAME_AR}${samplePart(sample)}، ${ARCHIVE_TAIL}`,
    jsonLdName: (name) => `قصائد قافية ${name}`,
    jsonLdDescLead: (name) => `مجموعة قصائد على قافية ${name}`,
    heading: (name, poemsLabel) => `${name} (${poemsLabel})`,
    emptyText: 'لا توجد قصائد لهذه القافية.',
    indexTitle: 'قوافي الشعر العربي وحروف الروي',
    indexDescription: (_known, termsLabel) =>
      `قوافي الشعر العربي من الهمزة إلى الياء، ${termsLabel} موثق بعدد القصائد لكل حرف روي.`,
    indexJsonLdName: 'القوافي الشعرية',
    indexJsonLdList: (termsLabel) =>
      `قائمة بجميع القوافي الشعرية في موقع ${SITE_NAME_AR} - ${termsLabel}`,
    indexJsonLdItem: (name, poemsLabel) => `قصائد على قافية ${name} - ${poemsLabel}`,
    indexHeading: (termsLabel) => `جميع القوافي (${termsLabel})`,
  },
  themes: {
    titleLead: (name) => `شعر ${name}`,
    description: (name, poemsLabel, poets) =>
      `تصفح ${poemsLabel} في غرض ${name} على ${SITE_NAME_AR}${poetsPart(poets)}، ${ARCHIVE_TAIL}`,
    jsonLdName: (name) => `قصائد غرض ${name}`,
    jsonLdDescLead: (name) => `مجموعة قصائد من غرض ${name}`,
    heading: (name, poemsLabel) => `قصائد ${name} (${poemsLabel})`,
    emptyText: 'لا توجد قصائد لهذا الغرض.',
    indexTitle: 'أغراض الشعر العربي',
    indexDescription: (known) =>
      `أغراض الشعر العربي: ${known.map((term) => term.name).join('، ')}.`,
    indexJsonLdName: 'أغراض الشعر',
    indexJsonLdList: (termsLabel) =>
      `قائمة بجميع أغراض الشعر في موقع ${SITE_NAME_AR} - ${termsLabel}`,
    indexJsonLdItem: (name, poemsLabel) => `قصائد من غرض ${name} - ${poemsLabel}`,
    indexHeading: (termsLabel) => `جميع الأغراض (${termsLabel})`,
  },
  collections: {
    titleLead: (name) => `ديوان ${name}`,
    description: (name, poemsLabel, _poets, sample) =>
      `تصفح ${poemsLabel} في ديوان ${name} على ${SITE_NAME_AR}${samplePart(sample)}، ${ARCHIVE_TAIL}`,
    jsonLdName: (name) => `قصائد ديوان ${name}`,
    jsonLdDescLead: (name) => `مجموعة قصائد من ديوان ${name}`,
    heading: (name, poemsLabel) => `قصائد ${name} (${poemsLabel})`,
    emptyText: 'لا توجد قصائد في هذا الديوان.',
    indexTitle: 'دواوين الشعر العربي وأمهات الكتب',
    indexDescription: (known) =>
      `دواوين ومختارات الشعر العربي على ${SITE_NAME_AR}: ${known.map((term) => term.name).join('، ')}، موثقة بعدد القصائد لكل ديوان.`,
    indexJsonLdName: 'دواوين الشعر',
    indexJsonLdList: (termsLabel) =>
      `قائمة بجميع دواوين الشعر في موقع ${SITE_NAME_AR} - ${termsLabel}`,
    indexJsonLdItem: (name, poemsLabel) => `قصائد من ديوان ${name} - ${poemsLabel}`,
    indexHeading: (termsLabel) => `جميع الدواوين (${termsLabel})`,
  },
} as const satisfies Readonly<Record<TermSection, TermPageText>>;

const feelings = {
  tree: 'شجرة المشاعر',
  indexTitle: 'شجرة المشاعر في الشعر العربي',
  indexDescription:
    'لا تعرف كيف تعبر عن شعورك؟ اختر ما يقرب منه في شجرة المشاعر، واقرأ من الشعر ما يشبهه.',
  indexJsonLdDescription: 'المشاعر في شجرة المشاعر، مع أبيات الشعر العربي التي تعبر عن كل منها',
  heading: (feeling) => `أبيات في ${feeling}`,
  itemDescription: (feeling, versesLabel) => `أبيات في ${feeling} (${versesLabel})`,
  description: (feeling, versesLabel, poets) =>
    `تصفح ${versesLabel} في ${feeling} من الشعر الجاهلي إلى الأندلسي${
      poets.length === 0 ? '' : `، من شعرائها ${poets.join(' و')}`
    }، ضمن أرشيف ${SITE_NAME_AR} الشامل للشعر العربي.`,
} as const satisfies FeelingsText;

const wordEndings = {
  indexHeading: 'كلمات تنتهي بحرف',
  indexDescription:
    'كلمات الشعر العربي مرتبة بحسب حروفها الأخيرة: اختر حرفا لتتصفح الكلمات التي تنتهي به، ثم ضيق البحث إلى حرفين وثلاثة وأربعة.',
  label: (ending) => {
    const letter = LETTER_NAMES[ending];
    return letter === undefined ? ending : `${letter} (${ending})`;
  },
  heading: (ending) => {
    const letter = LETTER_NAMES[ending];
    return letter === undefined
      ? `كلمات تنتهي بـ ${ending}`
      : `كلمات تنتهي بحرف ${letter} (${ending})`;
  },
  description: (heading, wordsLabel, firstWords) =>
    `${heading}: ${wordsLabel} من كلمات الشعر العربي مرتبة بحسب ورودها في أواخر الأبيات، منها ${firstWords.join('، ')}.`,
  longer: 'نهايات أطول',
} as const satisfies WordEndingsText;

const searchResults = {
  noResultsFor: (query) => `لا توجد نتائج لـ "${query}"`,
  pageTitle: (query) => `البحث عن "${query}"`,
  found: (resultsLabel, capped) =>
    capped ? `عثر على أكثر من ${resultsLabel}` : `عثر على ${resultsLabel}`,
  without: {
    filters: 'دون الفلاتر',
    exact: 'دون التطابق الحرفي',
    'filters-and-exact': 'دون الفلاتر والتطابق الحرفي',
  },
  broaden: {
    filters: 'إزالة الفلاتر',
    exact: 'إلغاء التطابق الحرفي',
    'filters-and-exact': 'إزالة الفلاتر والتطابق الحرفي',
  },
  needsJavaScript: 'يتطلب البحث تفعيل الجافاسكربت في المتصفح.',
  browsePoets: 'تصفح الشعراء',
} as const satisfies SearchResultsText;

const pages = {
  about: {
    title: 'من نحن',
    description: 'قافية موقع لقراءة الشعر العربي والبحث فيه، وهي أحد مشاريع راقم.',
  },
  privacy: {
    title: 'سياسة الخصوصية',
    description: 'المعلومات التي قد تجمعها قافية عند استخدام الموقع وواجهة البرمجة وخادم MCP.',
  },
  terms: {
    title: 'شروط الاستخدام',
    description: 'شروط استخدام موقع قافية وواجهة البرمجة وخادم MCP.',
  },
  developers: {
    title: 'للمطورين',
    description:
      'واجهة قافية البرمجية للقصائد والشعراء والبحور والقوافي والأغراض والدواوين والبحث، ضمن حدود الاستخدام.',
  },
  sponsorship: { title: 'الرعاية', description: 'شريط الراعي أعلى كل صفحات قافية.' },
  login: { title: 'تسجيل الدخول', description: 'سجل الدخول إلى حسابك في قافية.' },
  account: { title: 'حسابي', description: 'إعدادات الحساب ومفاتيح الواجهة البرمجية.' },
} as const satisfies PagesText;

const account = {
  chooseMethod: 'سجل دخول باستعمال إحدى الطرق التالية',
  signInFailed: 'تعذر تسجيل الدخول. حاول مرة أخرى.',
  signInEmailTaken: 'يوجد حساب بهذا البريد. سجّل الدخول بالطريقة التي استخدمتها من قبل.',
  continueWithGoogle: 'المتابعة باستعمال قوقل',
  continueWithGithub: 'المتابعة باستعمال قتهب',
  backHome: 'العودة إلى الصفحة الرئيسة',
  signOut: 'تسجيل الخروج',
  signOutEverywhere: 'تسجيل الخروج من كل الأجهزة',
  actionFailed: 'تعذر إتمام العملية. حاول مرة أخرى.',
  keysTitle: 'مفاتيح الواجهة البرمجية',
  usageThisHour: (used, requests) =>
    `${formatArabicNumber(used)} من ${formatArabicNumber(requests)} ${countedNoun(requests, COUNT_NOUN_FORMS.requests)} هذه الساعة`,
  planName: (slug) =>
    ({ free: 'مجاني', premium: 'مميز', enterprise: 'مؤسسات' } as Record<string, string>)[slug] ??
    slug,
  copyKeyNow: 'انسخ مفتاحك الآن، فلن يظهر مرة أخرى.',
  copy: 'نسخ',
  copied: 'تم النسخ',
  noKeys: 'لا توجد مفاتيح بعد.',
  revoke: 'إلغاء',
  revokeKey: (prefix) => `إلغاء المفتاح ${prefix}`,
  revokeTitle: (prefix) => `إلغاء المفتاح \u2068${prefix}\u2069؟`,
  revokeWarning: 'ستتوقف التطبيقات التي تستخدم هذا المفتاح عن العمل فورا، ولا يمكن التراجع عن ذلك.',
  cancel: 'تراجع',
  newKeyLabel: 'مفتاحك الجديد',
  createKey: 'إنشاء مفتاح',
  howToUse: 'طريقة الاستعمال',
  howToUseLead:
    'ترجع الواجهة JSON لكل ما في قافية: القصائد والشعراء والبحور والقوافي والأغراض والعصور والدواوين، والبحث. التفاصيل في',
  fullDocs: 'التوثيق الكامل',
  usageLimits: 'حدود الاستخدام',
} as const satisfies AccountText;

export const ar = {
  locale: 'ar',
  siteName: SITE_NAME_AR,
  tagline: SITE_TAGLINE_AR,
  homeDescription: SITE_DESCRIPTION,
  chrome,
  count: (kind, count) => formatArabicCount({ count, nounForms: COUNT_NOUN_FORMS[kind] }),
  number: formatArabicNumber,
  errors: {
    unexpected: 'عذرا، وقع خلل غير متوقع.',
    loadFailed: 'تعذر تحميل البيانات.',
    retry: 'إعادة المحاولة',
    goHome: 'العودة إلى الرئيسة',
    supportPrefix: 'إن استمرت المشكلة، راسلنا على',
  },
  search: {
    currentHeaderTitle: 'مرجع الشعر العربي',
    search: 'ابحث',
    filtersTitle: 'الفلاتر',
    erasLabel: 'العصور',
    metersLabel: 'البحور',
    poemTypesLabel: 'الأنواع',
    themesLabel: 'الأغراض',
    collectionsLabel: 'الدواوين',
    rhymesLabel: 'القوافي',
    allPlaceholder: 'الكل',
    noFilterResultsText: 'لا توجد نتائج بهذه الفلاتر',
    arabicOnlyError: 'البحث بالعربية فقط',
    poemsSearchPlaceholder: 'ابحث في أكثر من ٦ ملايين بيت',
    maxLengthErrorTemplate: 'يجب ألا يتجاوز النص {n} حرفا',
    poemsSectionTitle: 'القصائد',
    poetsSectionTitle: 'الشعراء',
    loadMorePoems: 'تحميل المزيد',
    exactLabel: 'تطابق حرفي',
    searching: 'جار البحث',
    stillTrying: 'ما زلنا نحاول الوصول إلى النتائج',
  },
  feelingVerse: {
    copyVerse: 'نسخ البيت',
    verseCopied: 'تم نسخ البيت',
  },
  toolbar: {
    label: 'أدوات القراءة',
    fontSizeDecrease: 'تصغير خط القصيدة',
    fontSizeIncrease: 'تكبير خط القصيدة',
    spacingDecrease: 'تضييق المسافة بين الأبيات',
    spacingIncrease: 'توسيع المسافة بين الأبيات',
    hideTashkeel: 'إخفاء التشكيل',
    copyPoem: 'نسخ القصيدة',
    poemCopied: 'تم نسخ القصيدة',
    copyFailed: 'تعذر النسخ. حاول مرة أخرى أو انسخ النص يدويا.',
    fontSizeStatus: 'حجم الخط',
    spacingStatus: 'المسافة بين الأبيات',
  },
  share: {
    open: 'فتح نافذة المشاركة',
    close: 'إغلاق نافذة المشاركة',
    poemTitle: 'مشاركة القصيدة',
    poetTitle: 'مشاركة صفحة الشاعر',
    quote: 'مشاركة',
    quoteTitle: 'مشاركة الأبيات',
    x: 'مشاركة على تويتر',
    facebook: 'مشاركة على فيسبوك',
    whatsapp: 'مشاركة على واتس',
    telegram: 'مشاركة على تلقرام',
    image: 'مشاركة كصورة',
    imageFile: 'قافية',
    imageFailed: 'تعذر إنشاء الصورة',
  },
  shareNetworks: {
    x: 'تويتر',
    whatsapp: 'واتس',
    facebook: 'فيسبوك',
    telegram: 'تلقرام',
    image: 'صورة',
  },
  poem: {
    adjacentNav: 'تصفح قصائد الشاعر',
    next: 'القصيدة التالية',
    noNext: 'لا توجد قصيدة تالية',
    previous: 'القصيدة السابقة',
    noPrevious: 'لا توجد قصيدة سابقة',
    variants: 'روايات أخرى للقصيدة',
    related: 'قصائد مشابهة',
    noRelated: 'لا توجد قصائد مشابهة حاليا.',
    variantOf: 'هذه رواية أخرى لقصيدة',
    meterLabel: 'البحر',
    lengthLabel: 'الطول',
    themeLabel: 'الغرض',
    muallaqaTitle: (poet) => `معلقة ${poet}`,
    listSeparator: '، ',
    translatedBy: (name) => `ترجمة ${name}.`,
    machineTranslated: 'ترجمة آلية.',
    readOriginal: 'اقرأ القصيدة العربية الأصلية',
    metaDescription: ({ title, poet, verseCount, meter, rhyme, opening }) => {
      const facets = [
        meter === undefined ? undefined : `بحر ${meter}`,
        rhyme === undefined ? undefined : `روي ${rhyme}`,
      ].filter((facet): facet is string => facet !== undefined);
      const facetsPart = facets.length === 0 ? '' : ` على ${facets.join(' و')}`;
      const verses = formatArabicCount({ count: verseCount, nounForms: COUNT_NOUN_FORMS.verses });
      const structural = `قصيدة ${title} نظمها ${poet}، ${verses}${facetsPart}.`;
      return opening === '' ? structural : `${structural} مطلعها: ${opening}.`;
    },
  },
  terms,
  feelings,
  wordEndings,
  searchResults,
  pages,
  account,
  poets: {
    indexTitle: 'شعراء العرب ودواوينهم',
    indexDescription: `صفحة الشعراء على ${SITE_NAME_AR}. تصفح دواوين الشعراء من العصر الجاهلي إلى المعاصر.`,
    indexListName: 'قائمة الشعراء',
    indexListDescription: `قائمة بجميع الشعراء في موقع ${SITE_NAME_AR}`,
    headingEra: (era, count) => `شعراء العصر ال${era} (${count})`,
    headingSearch: (query, count) => `نتائج البحث عن ${query} (${count})`,
    headingAll: (count) => `جميع الشعراء (${count})`,
    emptyFiltered: 'لا يوجد شعراء مطابقون',
    empty: 'لا يوجد المزيد من الشعراء',
    diwan: (poet) => `ديوان ${poet}`,
    descriptionLead: (poet) => `ديوان ${poet} على ${SITE_NAME_AR}.`,
    summary: (era, poems) => `شاعر ${era === undefined ? '' : `من العصر ال${era}، `}له ${poems}`,
    samples: (titles, all) => {
      if (titles.length === 0) return '';
      const quoted = titles.map((title) => `«${title}»`);
      return `${all ? ': ' : '، منها '}${quoted.join(' و')}`;
    },
    personDescription: (poet, poems) => `ديوان ${poet} (${poems})`,
    worksName: (poet) => `قصائد ${poet}`,
    workDescription: (title, meter) => `قصيدة (${title}) على ${meter}`,
    showMore: 'عرض المزيد',
    collapse: 'طي',
    searchByName: 'ابحث عن شاعر بالاسم',
    clearSearch: 'مسح البحث',
    noMatchingPoems: 'لا توجد قصائد مطابقة.',
    noPoems: 'لا توجد قصائد لهذا الشاعر.',
  },
  notFound: { code: toArabicDigits(404), message: 'الصفحة غير موجودة' },
  serverError: { code: toArabicDigits(500), message: 'حدث خطأ في الخادم' },
} as const satisfies Messages;

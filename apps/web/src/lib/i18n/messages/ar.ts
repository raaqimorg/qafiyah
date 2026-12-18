import { formatArabicNumber, toArabicDigits } from '@/lib/arabic';
import { countedNoun, formatArabicCount } from '@/lib/i18n/arabic-count';
import { LETTER_NAMES } from '@/lib/i18n/messages/letter-names';
import { SITE_DESCRIPTION, SITE_NAME_AR, SITE_TAGLINE_AR } from '@/lib/seo/site';

import { COUNT_NOUN_FORMS } from './ar-count-nouns';

import type {
  AccountMessages,
  LayoutMessages,
  FeelingsMessages,
  Messages,
  PagesMessages,
  SearchResultsMessages,
  TermPageMessages,
  TermExample,
  WordEndingsMessages,
} from './types';
import type { BrowsableTaxonomy } from '@/lib/browsable-taxonomies';

const layout = {
  skipToContent: 'تخط إلى المحتوى',
  mainMenu: 'القائمة الرئيسية',
  homeLabel: 'قافية - الرئيسة',
  menu: 'القائمة',
  nav: {
    home: 'الرئيسة',
    poets: 'الشعراء',
    eras: 'العصور',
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
    more: 'المزيد',
    colorScheme: 'المظهر',
    colorSchemeSystem: 'تلقائي',
    colorSchemeLight: 'فاتح',
    colorSchemeDark: 'داكن',
    x: 'تويتر',
    telegram: 'تلقرام',
    github: 'قتهب',
    about: 'من نحن',
    switchLanguage: 'تغيير اللغة',
    sponsorship: 'الرعاية',
    developers: 'للمطورين',
    privacy: 'الخصوصية',
    terms: 'الشروط',
    cookieSettings: 'ملفات الارتباط',
  },
  consent: {
    label: 'ملفات الارتباط',
    text: 'نستخدم أداة Google Analytics لنعرف كيف يستخدم الموقع. هل تسمح لها بحفظ ملفات الارتباط في متصفحك؟',
    privacy: 'سياسة الخصوصية',
    accept: 'أسمح',
    decline: 'لا أسمح',
  },
} as const satisfies LayoutMessages;

const CATALOG_TAIL = 'ضمن فهرس قافية الشامل للشعر العربي.';

const poetsPart = (poets: readonly string[]) =>
  poets.length > 0 ? `، من شعرائه ${poets.join(' و')}` : '';
const examplePart = (example: TermExample | undefined) =>
  example ? `، منها «${example.title}» نظمها ${example.poet}` : '';

const eraPhrase = (name: string) => (name.includes(' ') ? `عصر ${name}` : `العصر ال${name}`);
const ERA_POEMS: Readonly<Record<string, string>> = {
  جاهلي: 'قصائد الجاهليين',
  إسلامي: 'قصائد صدر الإسلام',
  أموي: 'قصائد الأمويين',
  عباسي: 'قصائد العباسيين',
  أندلسي: 'قصائد الأندلسيين',
  فاطمي: 'قصائد الفاطميين',
  أيوبي: 'قصائد الأيوبيين',
  مملوكي: 'قصائد عصر المماليك',
  عثماني: 'قصائد العثمانيين',
  حديث: 'قصائد العصر الحديث',
  معاصر: 'قصائد المعاصرين',
  'غير معروف': 'قصائد مجهولة العصر',
};

const taxonomies = {
  eras: {
    titleLead: (name) => `شعر ${eraPhrase(name)}: قصائده وشعراؤه`,
    description: (name, poemCountLabel, poets) =>
      `تصفح ${poemCountLabel} من شعر ${eraPhrase(name)} على ${SITE_NAME_AR}${poetsPart(poets)}، ${CATALOG_TAIL}`,
    jsonLdName: (name) => `قصائد ${eraPhrase(name)}`,
    jsonLdDescriptionLead: (name) => `مجموعة قصائد من شعر ${eraPhrase(name)}`,
    heading: (name, poemCountLabel) =>
      `${ERA_POEMS[name] ?? `قصائد ${eraPhrase(name)}`} (${poemCountLabel})`,
    emptyText: 'لا توجد قصائد في هذا العصر.',
    indexTitle: 'عصور الشعر العربي',
    indexDescription: (known, termCountLabel) =>
      `${termCountLabel} في الشعر العربي بالترتيب الزمني: ${known.map((term) => term.name).join('، ')}.`,
    indexJsonLdName: 'عصور الشعر',
    indexJsonLdList: (termCountLabel) =>
      `قائمة بجميع عصور الشعر في موقع ${SITE_NAME_AR} - ${termCountLabel}`,
    indexJsonLdItem: (name, poemCountLabel) => `قصائد ${eraPhrase(name)} - ${poemCountLabel}`,
    indexHeading: (termCountLabel) => `جميع العصور (${termCountLabel})`,
  },
  meters: {
    titleLead: (name) => `بحر ${name}: قصائده وشعراؤه`,
    description: (name, poemCountLabel, poets) =>
      `تصفح ${poemCountLabel} على بحر ${name} على ${SITE_NAME_AR}${poetsPart(poets)}، ${CATALOG_TAIL}`,
    jsonLdName: (name) => `قصائد بحر ${name}`,
    jsonLdDescriptionLead: (name) => `مجموعة قصائد على بحر ${name}`,
    heading: (name, poemCountLabel) => `قصائد بحر ${name} (${poemCountLabel})`,
    emptyText: 'لا توجد قصائد لهذا البحر.',
    indexTitle: 'بحور الشعر العربي',
    indexDescription: (known, termCountLabel) =>
      `${termCountLabel} في الشعر العربي، أبرزها ${[...known]
        .sort((a, b) => b.poemCount - a.poemCount)
        .slice(0, 6)
        .map((term) => term.name)
        .join('، ')}.`,
    indexJsonLdName: 'البحور الشعرية',
    indexJsonLdList: (termCountLabel) =>
      `قائمة بجميع البحور الشعرية في موقع ${SITE_NAME_AR} - ${termCountLabel}`,
    indexJsonLdItem: (name, poemCountLabel) => `قصائد من بحر ${name} - ${poemCountLabel}`,
    indexHeading: (termCountLabel) => `جميع البحور (${termCountLabel})`,
  },
  rhymes: {
    titleLead: (name) => `قصائد على روي ${name}`,
    description: (name, poemCountLabel, _poets, example) =>
      `تصفح ${poemCountLabel} قافيتها ${name} على ${SITE_NAME_AR}${examplePart(example)}، ${CATALOG_TAIL}`,
    jsonLdName: (name) => `قصائد قافية ${name}`,
    jsonLdDescriptionLead: (name) => `مجموعة قصائد على قافية ${name}`,
    heading: (name, poemCountLabel) => `${name} (${poemCountLabel})`,
    emptyText: 'لا توجد قصائد لهذه القافية.',
    indexTitle: 'قوافي الشعر العربي وحروف الروي',
    indexDescription: (_known, termCountLabel) =>
      `قوافي الشعر العربي من الهمزة إلى الياء، ${termCountLabel} موثق بعدد القصائد لكل حرف روي.`,
    indexJsonLdName: 'القوافي الشعرية',
    indexJsonLdList: (termCountLabel) =>
      `قائمة بجميع القوافي الشعرية في موقع ${SITE_NAME_AR} - ${termCountLabel}`,
    indexJsonLdItem: (name, poemCountLabel) => `قصائد على قافية ${name} - ${poemCountLabel}`,
    indexHeading: (termCountLabel) => `جميع القوافي (${termCountLabel})`,
  },
  themes: {
    titleLead: (name) => `شعر ${name}`,
    description: (name, poemCountLabel, poets) =>
      `تصفح ${poemCountLabel} في غرض ${name} على ${SITE_NAME_AR}${poetsPart(poets)}، ${CATALOG_TAIL}`,
    jsonLdName: (name) => `قصائد غرض ${name}`,
    jsonLdDescriptionLead: (name) => `مجموعة قصائد من غرض ${name}`,
    heading: (name, poemCountLabel) => `قصائد ${name} (${poemCountLabel})`,
    emptyText: 'لا توجد قصائد لهذا الغرض.',
    indexTitle: 'أغراض الشعر العربي',
    indexDescription: (known) =>
      `أغراض الشعر العربي: ${known.map((term) => term.name).join('، ')}.`,
    indexJsonLdName: 'أغراض الشعر',
    indexJsonLdList: (termCountLabel) =>
      `قائمة بجميع أغراض الشعر في موقع ${SITE_NAME_AR} - ${termCountLabel}`,
    indexJsonLdItem: (name, poemCountLabel) => `قصائد من غرض ${name} - ${poemCountLabel}`,
    indexHeading: (termCountLabel) => `جميع الأغراض (${termCountLabel})`,
  },
  collections: {
    titleLead: (name) => `ديوان ${name}`,
    description: (name, poemCountLabel, _poets, example) =>
      `تصفح ${poemCountLabel} في ديوان ${name} على ${SITE_NAME_AR}${examplePart(example)}، ${CATALOG_TAIL}`,
    jsonLdName: (name) => `قصائد ديوان ${name}`,
    jsonLdDescriptionLead: (name) => `مجموعة قصائد من ديوان ${name}`,
    heading: (name, poemCountLabel) => `قصائد ${name} (${poemCountLabel})`,
    emptyText: 'لا توجد قصائد في هذا الديوان.',
    indexTitle: 'دواوين الشعر العربي وأمهات الكتب',
    indexDescription: (known) =>
      `دواوين ومختارات الشعر العربي على ${SITE_NAME_AR}: ${known.map((term) => term.name).join('، ')}، موثقة بعدد القصائد لكل ديوان.`,
    indexJsonLdName: 'دواوين الشعر',
    indexJsonLdList: (termCountLabel) =>
      `قائمة بجميع دواوين الشعر في موقع ${SITE_NAME_AR} - ${termCountLabel}`,
    indexJsonLdItem: (name, poemCountLabel) => `قصائد من ديوان ${name} - ${poemCountLabel}`,
    indexHeading: (termCountLabel) => `جميع الدواوين (${termCountLabel})`,
  },
} as const satisfies Readonly<Record<BrowsableTaxonomy, TermPageMessages>>;

const feelings = {
  wheel: 'شجرة المشاعر',
  indexTitle: 'شجرة المشاعر في الشعر العربي',
  indexDescription:
    'لا تعرف كيف تعبر عن شعورك؟ اختر ما يقرب منه في شجرة المشاعر، واقرأ من الشعر ما يشبهه.',
  indexJsonLdDescription: 'المشاعر في شجرة المشاعر، مع أبيات الشعر العربي التي تعبر عن كل منها',
  heading: (feeling) => `أبيات في ${feeling}`,
  itemDescription: (feeling, verseCountLabel) => `أبيات في ${feeling} (${verseCountLabel})`,
  description: (feeling, verseCountLabel, poets) =>
    `تصفح ${verseCountLabel} في ${feeling} من الشعر الجاهلي إلى الأندلسي${
      poets.length === 0 ? '' : `، من شعرائها ${poets.join(' و')}`
    }، ضمن فهرس ${SITE_NAME_AR} الشامل للشعر العربي.`,
} as const satisfies FeelingsMessages;

const wordEndings = {
  indexTitle: 'كلمات تنتهي بحرف',
  indexHeading: (letterCountLabel) => `كلمات تنتهي بحرف (${letterCountLabel})`,
  indexDescription:
    'كلمات الشعر العربي مرتبة بحسب حروفها الأخيرة: اختر حرفا لتتصفح الكلمات التي تنتهي به، ثم ضيق البحث إلى حرفين وثلاثة وأربعة.',
  label: (wordEnding) => {
    const letter = LETTER_NAMES[wordEnding];
    return letter === undefined ? wordEnding : `${letter} (${wordEnding})`;
  },
  heading: (wordEnding) => {
    const letter = LETTER_NAMES[wordEnding];
    return letter === undefined
      ? `كلمات تنتهي بـ ${wordEnding}`
      : `كلمات تنتهي بحرف ${letter} (${wordEnding})`;
  },
  description: (heading, wordCountLabel, firstWords) =>
    `${heading}: ${wordCountLabel} من كلمات الشعر العربي مرتبة بحسب ورودها في أواخر الأبيات، منها ${firstWords.join('، ')}.`,
  longerWordEndings: 'نهايات أطول',
} as const satisfies WordEndingsMessages;

const searchResults = {
  noResultsFor: (query) => `لا توجد نتائج لـ "${query}"`,
  pageTitle: (query) => `البحث عن "${query}"`,
  found: (resultCountLabel, isCapped) =>
    isCapped ? `عثر على أكثر من ${resultCountLabel}` : `عثر على ${resultCountLabel}`,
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
} as const satisfies SearchResultsMessages;

const pages = {
  about: {
    title: 'من نحن',
    description:
      'قافية فهرس للشعر العربي من العصر الجاهلي إلى اليوم، للقراءة والبحث، وهي أحد مشاريع راقم.',
  },
  privacy: {
    title: 'سياسة الخصوصية',
    description: 'المعلومات التي قد تجمعها قافية عند استخدام الموقع وواجهة البرمجة وخادم MCP.',
  },
  terms: {
    title: 'شروط الاستخدام',
    description:
      'شروط استخدام موقع قافية وواجهة البرمجة وخادم MCP: المحتوى، والاستخدام، والكود، وإخلاء المسؤولية.',
  },
  developers: {
    title: 'للمطورين',
    description:
      'واجهة قافية البرمجية للقصائد والشعراء والبحور والقوافي والأغراض والدواوين والبحث، ضمن حدود الاستخدام.',
  },
  sponsorship: { title: 'الرعاية', description: 'شريط الراعي أعلى كل صفحات قافية.' },
  login: { title: 'تسجيل الدخول', description: 'سجل الدخول إلى حسابك في قافية.' },
  account: { title: 'حسابي', description: 'إعدادات الحساب ومفاتيح الواجهة البرمجية.' },
} as const satisfies PagesMessages;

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
  apiKeysTitle: 'مفاتيح الواجهة البرمجية',
  hourlyUsage: (count, limit) =>
    `${formatArabicNumber(count)} من ${formatArabicNumber(limit)} ${countedNoun(limit, COUNT_NOUN_FORMS.requests)} هذه الساعة`,
  planName: (slug) =>
    ({ free: 'مجاني', premium: 'مميز', enterprise: 'مؤسسات' } as Record<string, string>)[slug] ??
    slug,
  copyApiKeyNow: 'انسخ مفتاحك الآن، فلن يظهر مرة أخرى.',
  copy: 'نسخ',
  copied: 'تم النسخ',
  noApiKeys: 'لا توجد مفاتيح بعد.',
  revoke: 'إلغاء',
  revokeApiKey: (prefix) => `إلغاء المفتاح ${prefix}`,
  revokeApiKeyTitle: (prefix) => `إلغاء المفتاح \u2068${prefix}\u2069؟`,
  revokeWarning: 'ستتوقف التطبيقات التي تستخدم هذا المفتاح عن العمل فورا، ولا يمكن التراجع عن ذلك.',
  cancel: 'تراجع',
  newApiKeyLabel: 'مفتاحك الجديد',
  createApiKey: 'إنشاء مفتاح',
  howToUse: 'طريقة الاستعمال',
  howToUseLead:
    'ترجع الواجهة JSON لكل ما في قافية: القصائد والشعراء والبحور والقوافي والأغراض والعصور والدواوين، والبحث. التفاصيل في',
  fullDocs: 'التوثيق الكامل',
  usageLimits: 'حدود الاستخدام',
} as const satisfies AccountMessages;

export const ar = {
  locale: 'ar',
  siteName: SITE_NAME_AR,
  tagline: SITE_TAGLINE_AR,
  homeDescription: SITE_DESCRIPTION,
  layout,
  count: (noun, count) => formatArabicCount({ count, nounForms: COUNT_NOUN_FORMS[noun] }),
  number: formatArabicNumber,
  pageNumber: (lead, page) => `${lead}، الصفحة ${toArabicDigits(page)}`,
  errors: {
    unexpected: 'عذرا، وقع خلل غير متوقع.',
    loadFailed: 'تعذر تحميل البيانات.',
    retry: 'إعادة المحاولة',
    goHome: 'العودة إلى الرئيسة',
    supportPrefix: 'إن استمرت المشكلة، راسلنا على',
  },
  search: {
    search: 'ابحث',
    filtersTitle: 'الفلاتر',
    erasLabel: 'العصور',
    metersLabel: 'البحور',
    poemTypesLabel: 'الأنواع',
    themesLabel: 'الأغراض',
    collectionsLabel: 'الدواوين',
    poetLabel: 'الشاعر',
    poetSearchPlaceholder: 'ابحث باسم الشاعر',
    rhymesLabel: 'القوافي',
    allPlaceholder: 'الكل',
    noFilteredResults: 'لا توجد نتائج بهذه الفلاتر',
    unsupportedQueryError: 'البحث بالعربية فقط',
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
    copy: 'نسخ البيت',
    copied: 'تم نسخ البيت',
  },
  toolbar: {
    label: 'أدوات القراءة',
    fontSizeDecrease: 'تصغير خط القصيدة',
    fontSizeIncrease: 'تكبير خط القصيدة',
    spacingDecrease: 'تضييق المسافة بين الأبيات',
    spacingIncrease: 'توسيع المسافة بين الأبيات',
    hideDiacritics: 'إخفاء التشكيل',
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
    selectedVerses: 'مشاركة',
    selectedVersesTitle: 'مشاركة الأبيات',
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
    previousNextNav: 'تصفح قصائد الشاعر',
    next: 'القصيدة التالية',
    noNext: 'لا توجد قصيدة تالية',
    previous: 'القصيدة السابقة',
    noPrevious: 'لا توجد قصيدة سابقة',
    variants: 'روايات أخرى للقصيدة',
    related: 'قصائد مشابهة',
    noRelated: 'لا توجد قصائد مشابهة حاليا.',
    variantOf: 'هذه رواية أخرى لقصيدة',
    meterLabel: 'البحر',
    rhymeLabel: 'القافية',
    verseCountLabel: 'الطول',
    themeLabel: 'الغرض',
    muallaqaTitle: (poet) => `معلقة ${poet}`,
    listSeparator: '، ',
    translatedBy: (name) => `ترجمة ${name}.`,
    machineTranslated: 'ترجمة آلية.',
    readOriginal: 'اقرأ القصيدة العربية الأصلية',
    metaDescription: ({ title, poet, verseCount, meter, rhyme, opening }) => {
      const details = [
        meter === undefined ? undefined : `بحر ${meter}`,
        rhyme === undefined ? undefined : `روي ${rhyme}`,
      ].filter((detail): detail is string => detail !== undefined);
      const detailsPart = details.length === 0 ? '' : ` على ${details.join(' و')}`;
      const verses = formatArabicCount({ count: verseCount, nounForms: COUNT_NOUN_FORMS.verses });
      const structural = `قصيدة ${title} كاملة، نظمها ${poet}، ${verses}${detailsPart}.`;
      return opening === '' ? structural : `${structural} مطلعها: ${opening}.`;
    },
  },
  taxonomies,
  feelings,
  wordEndings,
  searchResults,
  pages,
  account,
  poets: {
    indexTitle: 'شعراء العرب ودواوينهم',
    indexDescription: `تصفح دواوين أكثر من ١٧ ألف شاعر على ${SITE_NAME_AR}، من العصر الجاهلي إلى المعاصر، مرتبين بعدد قصائدهم. ابحث بالاسم أو اختر عصرا، ومنهم ابن الرومي وأبو العلاء المعري.`,
    indexListName: 'قائمة الشعراء',
    indexListDescription: `قائمة بجميع الشعراء في موقع ${SITE_NAME_AR}`,
    headingEra: (era, count) => `شعراء العصر ال${era} (${count})`,
    headingSearch: (query, count) => `نتائج البحث عن ${query} (${count})`,
    headingAll: (count) => `جميع الشعراء (${count})`,
    emptyFiltered: 'لا يوجد شعراء مطابقون',
    empty: 'لا يوجد المزيد من الشعراء',
    poetTitle: (poet) => `ديوان ${poet}`,
    descriptionLead: (poet) => `ديوان ${poet} على ${SITE_NAME_AR}.`,
    poetSummary: (era, poems) =>
      `شاعر ${era === undefined ? '' : `من العصر ال${era}، `}له ${poems}`,
    exampleTitles: (titles, isAll) => {
      if (titles.length === 0) return '';
      const quoted = titles.map((title) => `«${title}»`);
      return `${isAll ? ': ' : '، منها '}${quoted.join(' و')}`;
    },
    jsonLdPoetDescription: (poet, poems) => `ديوان ${poet} (${poems})`,
    jsonLdPoemListName: (poet) => `قصائد ${poet}`,
    jsonLdPoemDescription: (title, meter) => `قصيدة (${title}) على ${meter}`,
    showMore: 'عرض المزيد',
    collapse: 'طي',
    searchByName: 'ابحث عن شاعر بالاسم',
    clearSearch: 'مسح البحث',
    noMatchingPoems: 'لا توجد قصائد مطابقة.',
    noPoems: 'لا توجد قصائد لهذا الشاعر.',
  },
  notFound: { status: toArabicDigits(404), message: 'الصفحة غير موجودة' },
  serverError: { status: toArabicDigits(500), message: 'حدث خطأ في الخادم' },
} as const satisfies Messages;

import { buildBreadcrumbList, type BreadcrumbListDoc } from '@/lib/seo/json-ld/breadcrumb-list';
import { sanitizeMetaText, truncateMetaText } from '@/lib/seo/meta-text';

import { buildAlternates, type Alternate } from './alternates';
import { localePath, type TranslatedLocale } from './locales';
import { MESSAGES } from './messages';

export type LocaleHead = {
  readonly title: string;
  readonly description: string;
  readonly canonical: string;
  readonly alternates: readonly Alternate[];
  readonly robotsIndex: boolean;
  readonly crumbs: BreadcrumbListDoc;
};

type Crumb = { readonly name: string; readonly arabicPath: string };

export function localeHead(input: {
  readonly locale: TranslatedLocale;
  readonly arabicPath: string;
  readonly arabicPagePath?: string | undefined;
  readonly locales: readonly string[];
  readonly title: string;
  readonly description: string;
  readonly crumbs: readonly Crumb[];
  readonly robotsIndex?: boolean | undefined;
}): LocaleHead {
  const messages = MESSAGES[input.locale];
  const pagePath = input.arabicPagePath ?? input.arabicPath;
  const firstPage = pagePath === input.arabicPath;
  return {
    title: `${sanitizeMetaText(input.title)} | ${messages.siteName}`,
    description: truncateMetaText(sanitizeMetaText(input.description)),
    canonical: localePath(input.locale, pagePath),
    alternates: firstPage ? buildAlternates(input.arabicPath, input.locales) : [],
    robotsIndex: input.robotsIndex ?? true,
    crumbs: buildBreadcrumbList([
      { name: messages.siteName, path: localePath(input.locale, '/') },
      ...input.crumbs.map((crumb) => ({
        name: crumb.name,
        path: localePath(input.locale, crumb.arabicPath),
      })),
    ]),
  };
}

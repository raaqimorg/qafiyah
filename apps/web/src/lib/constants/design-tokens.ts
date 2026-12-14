import { textLinkVariants } from '@/components/ui/text-link';

export const TYPE = {
  display: 'text-display',
  title: 'text-title',
  heading: 'text-heading',
  interfaceHeading: 'text-interface-heading',
  subheading: 'text-subheading',
  body: 'text-body',
  caption: 'text-caption',
  micro: 'text-micro',
} as const;

const PROSE_BODY = 'text-body leading-prose text-text-muted';

export const PROSE = {
  page: 'mx-auto flex w-full max-w-(--container-reading) flex-col py-16',
  title: 'text-title text-text',
  heading: 'text-subheading text-text',
  body: PROSE_BODY,
  paragraph: `${PROSE_BODY} max-w-(--container-prose)`,
  compact: 'text-body text-text-muted',
  note: 'text-micro text-text-subtle',
  code: 'overflow-x-auto rounded-md bg-surface-sunken px-4 py-3 text-start font-mono text-micro text-text focus-ring',
} as const;

export const SEARCH_TOOLS = {
  row: 'flex flex-wrap items-center justify-between gap-y-3',
  group: 'flex flex-wrap items-center gap-x-3 gap-y-3',
} as const;

export const LOGO_LINK =
  'rounded-md focus-ring transition-opacity hover:opacity-80 active:opacity-70';

export const HOME_SPACER = { idle: 'h-home-idle', results: 'h-home-results' } as const;

export const INLINE_LINK = textLinkVariants();

export const HIGHLIGHT_MARK =
  'rounded-sm bg-highlight box-decoration-clone px-1 py-0.5 text-surface forced-colors:bg-[Mark] forced-colors:text-[MarkText]';

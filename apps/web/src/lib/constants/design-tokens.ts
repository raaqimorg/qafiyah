import { textLinkVariants } from '@/components/ui/text-link';

export const HEADING = {
  page: 'text-title text-text',
  section: 'text-subheading text-text',
  group: 'text-heading text-text',
  panel: 'text-caption text-text',
  label: 'text-caption text-text-muted',
} as const;

export const PAGE_SPACE = { browse: 'my-14 xs:my-20 lg:my-28', page: 'py-16' } as const;

export const LIST_ROW = 'flex items-center justify-between gap-4 border-b border-border py-3';

const PROSE_BODY = 'text-body leading-prose text-text-muted';

export const PROSE = {
  page: `mx-auto flex w-full max-w-(--container-reading) flex-col ${PAGE_SPACE.page}`,
  body: PROSE_BODY,
  paragraph: `${PROSE_BODY} max-w-(--container-prose) wrap-anywhere`,
  caption: 'text-caption text-text-muted',
  list: 'flex flex-col gap-2 ps-6',
  note: 'text-micro text-text-subtle',
  code: 'overflow-x-auto rounded-md bg-surface-sunken px-4 py-3 text-start font-mono text-micro text-text focus-ring',
} as const;

export const SEARCH_TOOLS = {
  row: 'flex flex-wrap items-center justify-between gap-y-3',
  group: 'flex max-w-full flex-wrap items-center gap-3',
  button: 'h-auto min-h-control-lg max-w-full py-2 text-center whitespace-normal',
} as const;

export const LOGO_LINK =
  'rounded-md focus-ring transition-opacity hover:opacity-80 active:opacity-70';

export const HOME_SPACER = { idle: 'h-home-idle', results: 'h-home-results' } as const;

export const INLINE_LINK = textLinkVariants();

export const HIGHLIGHT_MARK =
  'rounded-sm bg-highlight box-decoration-clone px-1 py-0.5 text-surface forced-colors:bg-system-mark forced-colors:text-system-mark-text';

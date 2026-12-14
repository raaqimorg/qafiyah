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

export const INLINE_LINK = textLinkVariants();

export const HIGHLIGHT_MARK =
  'rounded-sm bg-highlight box-decoration-clone px-1 py-0.5 text-surface forced-colors:bg-[Mark] forced-colors:text-[MarkText]';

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

import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const FONT_SIZES = [
  'display',
  'title',
  'heading',
  'large',
  'label',
  'subheading',
  'body',
  'caption',
  'micro',
  'xxs',
  'verse',
  'poem-title',
  'poem-byline',
  'poem-meta',
  'error-code',
];

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      spacing: [
        'control-sm',
        'control-md',
        'control-lg',
        'columns',
        'home-idle',
        'home-results',
        'verse-gap',
        'verse-gap-wide',
        'halves-gap',
        'halves-gap-wide',
      ],
      radius: ['sheet'],
      shadow: ['raised', 'overlay'],
      leading: ['prose'],
    },
    classGroups: {
      'font-size': [{ text: FONT_SIZES }],
      duration: [{ duration: ['fast', 'base', 'slow'] }],
      'min-w': [{ 'min-w': ['verse'] }],
      'grid-rows': [{ 'grid-rows': ['page'] }],
      'list-style-type': [{ list: ['arabic-indic'] }],
      animate: [{ animate: ['feeling-draw', 'feeling-fade', 'copy-check'] }],
      pb: [{ pb: ['safe'] }],
      truncate: ['truncate-ink'],
      'line-clamp': ['line-clamp-ink-2'],
    },
  },
});

export function cn(...inputs: readonly ClassValue[]) {
  return twMerge(clsx(inputs));
}

const TRAILING_COUNT = /\(([^()]*)\)$/;

export function keepCountTogether(heading: string): string {
  return heading.replace(TRAILING_COUNT, (count) => count.replaceAll(' ', '\u00A0'));
}

import { cva } from 'class-variance-authority';

const chipVariants = cva(
  'inline-flex min-h-control-md shrink-0 items-center justify-center rounded-md border px-4 text-base whitespace-nowrap transition-colors duration-200 focus-ring md:px-6 md:text-lg',
  {
    variants: {
      selected: {
        true: 'border-transparent bg-accent text-surface forced-colors:bg-[Highlight] forced-colors:text-[HighlightText] forced-colors:forced-color-adjust-none',
        false: 'border-border bg-transparent text-text-muted hover:bg-surface-hover',
      },
    },
    defaultVariants: {
      selected: false,
    },
  }
);

export { chipVariants };

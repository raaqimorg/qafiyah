import { cva, type VariantProps } from 'class-variance-authority';

export const cardVariants = cva('', {
  variants: {
    variant: {
      row: '-mx-2 flex min-w-0 flex-col border-b border-border px-2 py-4 sm:py-5',
      boxed: 'rounded-md border border-border-strong',
      panel: 'rounded-lg border border-border bg-surface-raised',
      popover: 'rounded-md border border-border bg-surface-raised shadow-raised',
    },
    interactive: {
      true: 'cursor-pointer focus-ring transition-colors hover:bg-surface-hover active:bg-surface-pressed',
      false: '',
    },
  },
  defaultVariants: {
    variant: 'row',
    interactive: false,
  },
});

export type CardVariants = VariantProps<typeof cardVariants>;

import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

import type * as React from 'react';

const badgeVariants = cva(
  'inline-flex max-w-full items-center rounded-sm border px-2.5 py-0.5 text-xxs font-normal wrap-anywhere',
  {
    variants: {
      variant: {
        outline: 'shrink-0 border-border text-text-subtle',
        highlight: 'border-transparent bg-highlight text-surface',
      },
    },
    defaultVariants: {
      variant: 'outline',
    },
  }
);

type BadgeProps = React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>;

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };

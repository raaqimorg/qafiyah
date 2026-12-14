import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

import type * as React from 'react';

const badgeVariants = cva(
  'inline-flex items-center rounded-sm border px-2.5 py-0.5 text-xxs font-normal',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-accent text-surface',
        secondary: 'border-transparent bg-surface-sunken text-text',
        destructive: 'border-transparent bg-danger text-surface',
        outline: 'text-text',
        highlight: 'border-transparent bg-highlight text-surface',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

type BadgeProps = React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof badgeVariants>;

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };

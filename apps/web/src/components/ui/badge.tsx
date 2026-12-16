import { cva, type VariantProps } from 'class-variance-authority';

import type * as React from 'react';

const badgeVariants = cva(
  'inline-flex max-w-full items-center rounded-sm border px-2.5 py-0.5 text-xxs font-normal wrap-anywhere',
  {
    variants: {
      variant: {
        outline: 'shrink-0 border-border text-text-subtle group-active:text-text-muted',
        brand: 'border-transparent bg-brand text-surface',
      },
    },
    defaultVariants: {
      variant: 'outline',
    },
  }
);

type BadgeProps = Omit<React.HTMLAttributes<HTMLSpanElement>, 'className'> &
  VariantProps<typeof badgeVariants>;

function Badge({ variant, ...props }: BadgeProps) {
  return <span className={badgeVariants({ variant })} {...props} />;
}

export { Badge, badgeVariants };

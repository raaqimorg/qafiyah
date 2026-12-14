import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/lib/utils';

const textLinkVariants = cva(
  "relative rounded-sm focus-ring pointer-coarse:before:absolute pointer-coarse:before:left-1/2 pointer-coarse:before:w-full pointer-coarse:before:min-w-control-md pointer-coarse:before:-translate-x-1/2 pointer-coarse:before:-inset-y-3.5 pointer-coarse:before:content-['']",
  {
    variants: {
      variant: {
        inline:
          'text-highlight underline underline-offset-4 transition-opacity hover:opacity-80 active:opacity-70',
        quiet: 'hover:underline active:opacity-70',
      },
    },
    defaultVariants: {
      variant: 'inline',
    },
  }
);

type TextLinkProps = React.AnchorHTMLAttributes<HTMLAnchorElement> &
  VariantProps<typeof textLinkVariants>;

const TextLink = React.forwardRef<HTMLAnchorElement, TextLinkProps>(
  ({ className, variant, children, ...props }, ref) => (
    <a ref={ref} className={cn(textLinkVariants({ variant }), className)} {...props}>
      {children}
    </a>
  )
);
TextLink.displayName = 'TextLink';

export { TextLink, textLinkVariants };

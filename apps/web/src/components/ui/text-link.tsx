import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/lib/utils';

const TOUCH_HIT_AREA =
  "wrap-anywhere pointer-coarse:before:absolute pointer-coarse:before:left-1/2 pointer-coarse:before:w-full pointer-coarse:before:min-w-control-md pointer-coarse:before:-translate-x-1/2 pointer-coarse:before:-inset-y-3.5 pointer-coarse:before:content-['']";

const CURRENT_PAGE =
  'aria-[current=page]:text-text aria-[current=page]:underline aria-[current=page]:decoration-highlight aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-4';

const linkStyles = cva('relative rounded-sm focus-ring', {
  variants: {
    variant: {
      inline: cn(
        TOUCH_HIT_AREA,
        'text-highlight underline underline-offset-4 transition-opacity hover:opacity-80 active:opacity-70'
      ),
      quiet: cn(TOUCH_HIT_AREA, 'hover:underline active:opacity-70'),
      subtle: cn(
        TOUCH_HIT_AREA,
        'text-text-subtle underline underline-offset-4 transition-colors hover:text-text active:opacity-70'
      ),
      nav: cn(
        CURRENT_PAGE,
        'inline-flex min-h-control-md min-w-control-md items-center justify-center text-text-muted transition-colors duration-fast hover:text-text active:opacity-70'
      ),
      menu: cn(CURRENT_PAGE, 'block py-3 text-text-muted hover:text-text active:opacity-70'),
    },
    tone: {
      muted: 'text-text-muted hover:text-text',
      danger: 'text-danger',
      current: 'text-inherit',
    },
  },
  defaultVariants: {
    variant: 'inline',
  },
});

type TextLinkStyleProps = VariantProps<typeof linkStyles>;

const textLinkVariants = (props?: TextLinkStyleProps) => cn(linkStyles(props));

type TextLinkProps = React.AnchorHTMLAttributes<HTMLAnchorElement> & TextLinkStyleProps;

const TextLink = React.forwardRef<HTMLAnchorElement, TextLinkProps>(
  ({ className, variant, tone, children, ...props }, ref) => (
    <a ref={ref} className={cn(textLinkVariants({ variant, tone }), className)} {...props}>
      {children}
    </a>
  )
);
TextLink.displayName = 'TextLink';

export { TextLink, textLinkVariants };

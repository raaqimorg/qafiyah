import { cva } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/lib/utils';

const iconButtonVariants = cva(
  'inline-flex size-control-md shrink-0 items-center justify-center rounded-md text-text-subtle transition-colors focus-ring hover:bg-surface-hover hover:text-text active:bg-surface-pressed disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none',
  {
    variants: {
      variant: {
        ghost: '',
        outline: 'border border-border bg-surface',
      },
      pressed: {
        true: 'bg-surface-sunken text-text',
        false: '',
      },
    },
    defaultVariants: {
      variant: 'ghost',
      pressed: false,
    },
  }
);

type IconButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  'aria-label': string;
  variant?: 'ghost' | 'outline';
  pressed?: boolean;
};

const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ className, type, variant, pressed, ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type ?? 'button'}
        aria-pressed={pressed}
        className={cn(iconButtonVariants({ variant, pressed: pressed ?? false }), className)}
        {...props}
      />
    );
  }
);
IconButton.displayName = 'IconButton';

export { IconButton, iconButtonVariants };

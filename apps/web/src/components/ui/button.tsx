import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md transition-colors focus-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-(--icon-md) [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-accent text-surface hover:opacity-90',
        destructive: 'bg-danger text-surface hover:opacity-90',
        'destructive-outline': 'border border-danger text-danger hover:bg-surface-hover',
        outline: 'border border-border bg-surface hover:bg-surface-hover',
        secondary: 'bg-surface-sunken text-text hover:bg-surface-hover',
        ghost: 'hover:bg-surface-hover',
        link: 'text-highlight underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-control-sm px-3 text-sm',
        md: 'h-control-md px-4 text-base',
        lg: 'h-control-lg px-6 text-base',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'md',
    },
  }
);

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>;

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };

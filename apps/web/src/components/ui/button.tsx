import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md transition-colors focus-ring disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-accent text-surface hover:opacity-90 active:opacity-80',
        'destructive-outline':
          'border border-danger text-danger hover:bg-surface-hover active:bg-surface-pressed',
        outline:
          'border border-border-strong bg-surface hover:bg-surface-hover active:bg-surface-pressed',
        ghost:
          'hover:bg-surface-hover active:bg-surface-pressed aria-pressed:bg-surface-sunken aria-pressed:text-text aria-pressed:hover:bg-surface-hover aria-pressed:active:bg-surface-pressed forced-colors:aria-pressed:bg-system-highlight forced-colors:aria-pressed:hover:bg-system-highlight forced-colors:aria-pressed:active:bg-system-highlight forced-colors:aria-pressed:text-system-highlight-text forced-colors:aria-pressed:forced-color-adjust-none',
        subtle:
          'text-text-subtle hover:bg-surface-hover hover:text-text active:bg-surface-pressed aria-pressed:bg-surface-sunken aria-pressed:text-text aria-pressed:hover:bg-surface-hover aria-pressed:active:bg-surface-pressed forced-colors:aria-pressed:bg-system-highlight forced-colors:aria-pressed:hover:bg-system-highlight forced-colors:aria-pressed:active:bg-system-highlight forced-colors:aria-pressed:text-system-highlight-text forced-colors:aria-pressed:forced-color-adjust-none',
        toggle:
          'border border-border-strong text-text-subtle hover:bg-surface-hover hover:text-text-muted active:bg-surface-pressed aria-expanded:border-text aria-expanded:text-text aria-pressed:border-text aria-pressed:text-text forced-colors:aria-pressed:bg-system-highlight forced-colors:aria-pressed:text-system-highlight-text forced-colors:aria-pressed:forced-color-adjust-none forced-colors:aria-expanded:bg-system-highlight forced-colors:aria-expanded:text-system-highlight-text forced-colors:aria-expanded:forced-color-adjust-none',
        chip: 'border border-border-strong text-text-muted hover:bg-surface-hover active:bg-surface-pressed md:px-6 md:text-body aria-[current=page]:border-transparent aria-[current=page]:bg-accent aria-[current=page]:text-surface aria-[current=page]:hover:bg-accent forced-colors:aria-[current=page]:bg-system-highlight forced-colors:aria-[current=page]:text-system-highlight-text forced-colors:aria-[current=page]:forced-color-adjust-none',
      },
      size: {
        sm: 'h-control-sm px-3 text-micro [&_svg]:size-(--icon-md)',
        md: 'h-control-md px-4 text-caption [&_svg]:size-(--icon-md)',
        lg: 'h-control-lg px-6 text-caption [&_svg]:size-(--icon-md)',
        icon: 'size-control-md shrink-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'md',
    },
  }
);

type ButtonBaseProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed'> &
  Omit<VariantProps<typeof buttonVariants>, 'size'> & {
    pressed?: boolean;
  };

type ButtonProps = ButtonBaseProps &
  ({ size?: 'sm' | 'md' | 'lg' | null } | { size: 'icon'; 'aria-label': string });

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, pressed, type, ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type ?? 'button'}
        aria-pressed={pressed}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };

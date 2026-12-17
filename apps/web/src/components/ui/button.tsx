import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/lib/class-names';

const LABEL_ICON = '[&_svg]:size-(--icon-md)';

const FORCED_PRESSED = [
  'forced-colors:aria-pressed:bg-system-highlight',
  'forced-colors:aria-pressed:text-system-highlight-text',
  'forced-colors:aria-pressed:forced-color-adjust-none',
].join(' ');

const PRESSED_FILL = [
  'aria-pressed:bg-surface-sunken',
  'aria-pressed:text-text',
  'aria-pressed:hover:bg-surface-hover',
  'aria-pressed:active:bg-surface-pressed',
  'forced-colors:aria-pressed:hover:bg-system-highlight',
  'forced-colors:aria-pressed:active:bg-system-highlight',
  FORCED_PRESSED,
].join(' ');

const buttonStyles = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md transition-colors focus-ring disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-surface hover:opacity-90 active:opacity-80 focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
        'destructive-outline':
          'border border-danger text-danger hover:bg-surface-hover active:bg-surface-hover',
        outline:
          'border border-border-strong bg-surface hover:bg-surface-hover active:bg-surface-pressed',
        plain: 'text-text-subtle hover:text-text active:text-text-muted',
        subtle: `text-text-subtle hover:bg-surface-hover hover:text-text active:bg-surface-pressed active:text-text ${PRESSED_FILL}`,
        toggle: `border border-border-strong text-text-subtle hover:bg-surface-hover hover:text-text-muted active:bg-surface-pressed active:text-text-muted aria-expanded:border-text aria-expanded:bg-surface-sunken aria-expanded:text-text aria-expanded:hover:bg-surface-hover aria-pressed:border-text ${PRESSED_FILL} forced-colors:aria-expanded:bg-system-highlight forced-colors:aria-expanded:text-system-highlight-text forced-colors:aria-expanded:forced-color-adjust-none`,
        chip: 'border border-border-strong text-text-muted hover:bg-surface-hover active:bg-surface-pressed md:px-6 md:text-body aria-[current=page]:border-transparent aria-[current=page]:bg-primary aria-[current=page]:text-surface aria-[current=page]:hover:bg-primary aria-[current=page]:focus-visible:ring-offset-2 aria-[current=page]:focus-visible:ring-offset-surface forced-colors:aria-[current=page]:bg-system-highlight forced-colors:aria-[current=page]:text-system-highlight-text forced-colors:aria-[current=page]:forced-color-adjust-none',
      },
      size: {
        sm: `h-control-sm px-3 text-micro ${LABEL_ICON}`,
        md: `h-control-md px-4 text-caption ${LABEL_ICON}`,
        lg: `h-control-lg px-6 text-caption ${LABEL_ICON}`,
        icon: 'size-control-md shrink-0',
      },
      wrap: {
        true: 'h-auto whitespace-normal py-2 text-center',
        false: '',
      },
    },
    compoundVariants: [
      { wrap: true, size: 'sm', class: 'min-h-control-sm' },
      { wrap: true, size: 'md', class: 'min-h-control-md' },
      { wrap: true, size: 'lg', class: 'min-h-control-lg' },
    ],
    defaultVariants: {
      variant: 'default',
      size: 'md',
      wrap: false,
    },
  }
);

const buttonVariants = (props?: VariantProps<typeof buttonStyles>) => cn(buttonStyles(props));

type ButtonBaseProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed'> &
  Omit<VariantProps<typeof buttonStyles>, 'size'> & {
    pressed?: boolean;
  };

type ButtonProps = ButtonBaseProps &
  ({ size?: 'sm' | 'md' | 'lg' | null } | { size: 'icon'; 'aria-label': string });

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, wrap, pressed, type, ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type ?? 'button'}
        aria-pressed={pressed}
        className={cn(buttonVariants({ variant, size, wrap }), className)}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };

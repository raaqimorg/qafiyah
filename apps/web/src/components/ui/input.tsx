import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/lib/utils';

const inputVariants = cva(
  'flex w-full bg-transparent text-caption text-ellipsis text-text transition-colors placeholder:text-text-subtle disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        box: 'rounded-md border border-border-strong px-3 focus-ring',
        underline:
          'rounded-none border-0 border-b border-border-strong outline-hidden hover:border-text-subtle focus-visible:border-b-2 focus-visible:border-text aria-invalid:border-danger md:text-body',
      },
      size: {
        md: 'h-control-md',
        lg: 'h-control-lg',
      },
    },
    defaultVariants: {
      variant: 'box',
      size: 'lg',
    },
  }
);

type InputProps = Omit<React.ComponentProps<'input'>, 'size'> &
  VariantProps<typeof inputVariants> & {
    label: string;
    labelHidden?: boolean;
  };

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, labelHidden, variant, size, id, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    return (
      <>
        <label
          htmlFor={inputId}
          className={labelHidden === true ? 'sr-only' : 'mb-1 block text-micro'}
        >
          {label}
        </label>
        <input
          id={inputId}
          ref={ref}
          className={cn(inputVariants({ variant, size }), className)}
          {...props}
        />
      </>
    );
  }
);
Input.displayName = 'Input';

export { Input, inputVariants };

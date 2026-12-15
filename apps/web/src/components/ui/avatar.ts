import { cva } from 'class-variance-authority';

export const avatarVariants = cva(
  'inline-flex shrink-0 items-center justify-center rounded-full bg-surface-pressed bg-cover bg-center text-text-muted',
  {
    variants: {
      size: {
        sm: 'size-5 text-xxs',
        fill: 'size-full text-xxs',
        lg: 'size-12 text-body',
      },
    },
    defaultVariants: {
      size: 'sm',
    },
  }
);

import { cva } from 'class-variance-authority';

export const noticeVariants = cva('rounded-md border px-4 py-3 text-caption', {
  variants: {
    tone: {
      danger: 'border-danger text-danger',
      brand: 'border-brand text-text',
    },
  },
  defaultVariants: { tone: 'danger' },
});

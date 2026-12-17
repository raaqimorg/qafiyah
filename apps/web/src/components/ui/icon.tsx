import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/class-names';

import type { ComponentType } from 'react';

export type IconGlyphProps = {
  readonly className?: string;
  readonly strokeWidth?: number;
  readonly 'aria-hidden'?: 'true';
};

const ICON_STROKE_WIDTH = 1.75;

const iconVariants = cva('shrink-0', {
  variants: {
    size: {
      xs: 'size-(--icon-xs)',
      sm: 'size-(--icon-sm)',
      md: 'size-(--icon-md)',
      lg: 'size-(--icon-lg)',
      xl: 'size-(--icon-xl)',
    },
  },
  defaultVariants: {
    size: 'md',
  },
});

type IconProps = VariantProps<typeof iconVariants> & {
  readonly icon: ComponentType<IconGlyphProps>;
  readonly className?: string;
};

function Icon({ icon: Glyph, size, className }: IconProps) {
  return (
    <Glyph
      aria-hidden="true"
      strokeWidth={ICON_STROKE_WIDTH}
      className={cn(iconVariants({ size }), className)}
    />
  );
}

export { Icon, iconVariants };

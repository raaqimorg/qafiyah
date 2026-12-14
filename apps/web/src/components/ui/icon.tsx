import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

import type { LucideIcon } from 'lucide-react';

const ICON_STROKE_WIDTH = 1.75;

const iconVariants = cva('shrink-0', {
  variants: {
    size: {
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
  icon: LucideIcon;
  className?: string;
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

export { ICON_STROKE_WIDTH, Icon, iconVariants };

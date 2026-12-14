import { cardVariants } from '@/components/ui/card';
import { TYPE } from '@/lib/constants/design-tokens';

export const PARAGRAPH = `${TYPE.body} text-text-muted`;
export const NOTE = 'text-micro text-text-subtle';
export const SECTION_HEADING = `${TYPE.subheading} text-text`;
export const PANEL = cardVariants({ variant: 'panel' });

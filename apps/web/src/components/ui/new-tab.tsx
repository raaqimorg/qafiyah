import { ArrowUpRight } from 'lucide-react';

import { Icon } from '@/components/ui/icon';

const WORD_JOINER = '\u2060';

export const NEW_TAB_NOTE_ID = 'new-tab-note';

export const NEW_TAB_LINK = {
  target: '_blank',
  rel: 'noopener noreferrer',
  'aria-describedby': NEW_TAB_NOTE_ID,
} as const;

export function NewTabIcon() {
  return (
    <span className="whitespace-nowrap">
      {WORD_JOINER}
      <Icon
        icon={ArrowUpRight}
        size="xs"
        className="ms-0.5 inline-block align-[-0.125em] rtl:-scale-x-100"
      />
    </span>
  );
}

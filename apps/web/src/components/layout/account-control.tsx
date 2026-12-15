import * as React from 'react';

import { avatarVariants } from '@/components/ui/avatar';
import { textLinkVariants } from '@/components/ui/text-link';
import { browserStorage } from '@/lib/browser-storage';
import { VIEWER_STORAGE_KEY } from '@/lib/constants/config';
import { localized, messagesFor } from '@/lib/i18n/page';
import { cn } from '@/lib/utils';
import { initialOf, stateFromSnapshot, type ViewerState } from '@/lib/viewer-cache';
import { hasViewerHint, loadViewer } from '@/lib/viewer-session';

const SLOT = 'hidden min-w-28 items-center justify-end in-data-viewer:inline-flex';
const NAV_ITEM = cn(textLinkVariants({ variant: 'nav' }), 'gap-2 px-1.5 whitespace-nowrap xl:px-1');
const COMPACT_LINK = cn(
  avatarVariants({ size: 'fill' }),
  "relative focus-ring after:absolute after:-inset-3 after:content-[''] xxs:after:-inset-2.5"
);
const COMPACT_SLOT =
  'hidden size-5 items-center justify-center xxs:size-6 in-data-viewer:inline-flex';

import type { Locale } from '@qafiyah/config';

type Props = {
  readonly compact?: boolean;
  readonly locale?: Locale | undefined;
};

type AccountLink = { readonly href: string; readonly label: string };

function readSnapshot(): string {
  if (!hasViewerHint()) return 'anonymous';
  try {
    return localStorage.getItem(VIEWER_STORAGE_KEY) ?? 'loading';
  } catch {
    return 'loading';
  }
}

const subscribeToNothing = () => () => {};

export function AccountControl({ compact = false, locale = 'ar' }: Props) {
  const link: AccountLink = {
    href: localized(locale, '/account'),
    label: messagesFor(locale).chrome.account,
  };
  const snapshot = React.useSyncExternalStore(subscribeToNothing, readSnapshot, () => null);
  const [fetched, setFetched] = React.useState<ViewerState | undefined>(undefined);

  React.useEffect(() => {
    let active = true;
    const load = async () => {
      const result = await loadViewer();
      if (!active) return;
      if (result.kind === 'failed') {
        if (!hasViewerHint()) setFetched({ kind: 'anonymous' });
        return;
      }
      setFetched(result);
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const state = fetched ?? stateFromSnapshot(browserStorage, snapshot);
  if (state.kind === 'anonymous') return null;

  return <span className={compact ? COMPACT_SLOT : SLOT}>{renderState(state, compact, link)}</span>;
}

function renderKnownViewer(compact: boolean, link: AccountLink): React.ReactNode {
  const shown = 'hidden in-data-[viewer=signed-in]:inline-flex';
  const avatar = 'bg-(image:--viewer-avatar) before:content-(--viewer-initial)';
  if (compact) {
    return (
      <a
        href={link.href}
        rel="nofollow"
        aria-label={link.label}
        className={cn(shown, COMPACT_LINK, avatar)}
      />
    );
  }
  return (
    <a href={link.href} rel="nofollow" className={cn(NAV_ITEM, shown)}>
      <span aria-hidden="true" className={cn(avatarVariants({ size: 'sm' }), avatar)} />
      {link.label}
    </a>
  );
}

function renderSkeleton(compact: boolean, onlyWhileLoading: boolean): React.ReactNode {
  const shown = onlyWhileLoading ? 'hidden in-data-[viewer=loading]:inline-flex' : 'inline-flex';
  if (compact) {
    return (
      <span
        aria-hidden="true"
        className={cn(shown, 'size-full rounded-full bg-surface-sunken motion-safe:animate-pulse')}
      />
    );
  }
  return (
    <span aria-hidden="true" className={cn(shown, '-me-2 items-center gap-2 px-2 py-1')}>
      <span className="size-5 rounded-full bg-surface-sunken motion-safe:animate-pulse" />
      <span className="h-4 w-10 rounded-sm bg-surface-sunken motion-safe:animate-pulse" />
    </span>
  );
}

function renderState(
  state: Exclude<ViewerState, { readonly kind: 'anonymous' }>,
  compact: boolean,
  link: AccountLink
): React.ReactNode {
  if (state.kind === 'pending') {
    return (
      <>
        {renderKnownViewer(compact, link)}
        {renderSkeleton(compact, true)}
      </>
    );
  }
  if (state.kind === 'loading') return renderSkeleton(compact, false);

  const { avatarData } = state.viewer;
  const avatarStyle = avatarData === null ? undefined : { backgroundImage: `url("${avatarData}")` };
  const initial = avatarData === null ? initialOf(state.viewer) : null;

  if (compact) {
    return (
      <a
        href={link.href}
        rel="nofollow"
        aria-label={link.label}
        className={COMPACT_LINK}
        style={avatarStyle}
      >
        {initial}
      </a>
    );
  }

  return (
    <a href={link.href} rel="nofollow" className={NAV_ITEM}>
      <span aria-hidden="true" className={avatarVariants({ size: 'sm' })} style={avatarStyle}>
        {initial}
      </span>
      {link.label}
    </a>
  );
}

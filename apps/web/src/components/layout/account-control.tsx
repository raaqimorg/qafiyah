import * as React from 'react';

import { avatarVariants } from '@/components/ui/avatar';
import { textLinkVariants } from '@/components/ui/text-link';
import { CACHED_USER_STORAGE_KEY } from '@/lib/account/cached-user';
import { initialOf, stateFromSnapshot, type ViewerState } from '@/lib/account/cached-user';
import { hasViewerHint, loadViewer } from '@/lib/account/current-user';
import { browserStorage } from '@/lib/browser/storage';
import { cn } from '@/lib/class-names';
import { pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';

const SLOT = 'hidden items-center lg:min-w-28 justify-end in-data-user:inline-flex';
const NAV_ITEM = cn(textLinkVariants({ variant: 'nav' }), 'gap-2 px-1.5 whitespace-nowrap xl:px-1');
const LABEL = 'sr-only lg:not-sr-only';
const COMPACT_LINK = cn(
  avatarVariants({ size: 'fill' }),
  "relative focus-ring after:absolute after:-inset-3 after:content-[''] xxs:after:-inset-2.5"
);
const COMPACT_SLOT =
  'hidden size-5 items-center justify-center xxs:size-6 in-data-user:inline-flex';

import type { Locale } from '@qafiyah/config';

type Props = {
  readonly compact?: boolean;
  readonly locale?: Locale | undefined;
};

type AccountLink = { readonly href: string; readonly label: string };

function readSnapshot(): string {
  if (!hasViewerHint()) return 'anonymous';
  try {
    return localStorage.getItem(CACHED_USER_STORAGE_KEY) ?? 'loading';
  } catch {
    return 'loading';
  }
}

const subscribeToNothing = () => () => {};

export function AccountControl({ compact = false, locale = 'ar' }: Props) {
  const link: AccountLink = {
    href: pathForLocale(locale, '/account'),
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
  const shown = 'hidden in-data-[user=signed-in]:inline-flex';
  const avatar = 'bg-(image:--user-avatar) before:content-(--user-initial)';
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
      <span className={LABEL}>{link.label}</span>
    </a>
  );
}

function renderSkeleton(
  compact: boolean,
  onlyWhileLoading: boolean,
  label: string
): React.ReactNode {
  const shown = onlyWhileLoading ? 'hidden in-data-[user=loading]:inline-flex' : 'inline-flex';
  if (compact) {
    return (
      <span
        aria-hidden="true"
        className={cn(shown, 'size-full rounded-full bg-surface-sunken motion-safe:animate-pulse')}
      />
    );
  }
  return (
    <span aria-hidden="true" className={cn(NAV_ITEM, shown, 'pointer-events-none no-underline')}>
      <span
        className={cn(
          avatarVariants({ size: 'sm' }),
          'bg-surface-sunken motion-safe:animate-pulse'
        )}
      />
      <span className="hidden rounded-sm bg-surface-sunken text-transparent motion-safe:animate-pulse lg:inline">
        {label}
      </span>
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
        {renderSkeleton(compact, true, link.label)}
      </>
    );
  }
  if (state.kind === 'loading') return renderSkeleton(compact, false, link.label);

  const { avatarData } = state.viewer;
  const avatarStyle = avatarData === null ? undefined : { backgroundImage: `url("${avatarData}")` };
  const initial = avatarData === null ? initialOf(state.viewer) : null;

  if (compact) {
    return (
      <a
        href={link.href}
        rel="nofollow"
        aria-label={link.label}
        className={cn(COMPACT_LINK, 'ph-no-capture')}
        style={avatarStyle}
      >
        {initial}
      </a>
    );
  }

  return (
    <a href={link.href} rel="nofollow" className={NAV_ITEM}>
      <span
        aria-hidden="true"
        className={cn(avatarVariants({ size: 'sm' }), 'ph-no-capture')}
        style={avatarStyle}
      >
        {initial}
      </span>
      <span className={LABEL}>{link.label}</span>
    </a>
  );
}

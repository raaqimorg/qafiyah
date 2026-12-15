'use client';

import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { match } from 'ts-pattern';

import { Icon } from '@/components/ui/icon';
import { textLinkVariants } from '@/components/ui/text-link';
import { captureEvent } from '@/lib/analytics/capture-event';
import { fetchRandomPoemSlugWithRetry } from '@/lib/api/random-poem';
import { WEB_API_PROXY_PREFIX } from '@/lib/constants/config';
import { localized, messagesFor } from '@/lib/i18n/page';
import { reportError } from '@/lib/observability/report-error';
import { poemUrl } from '@/lib/urls';
import { cn } from '@/lib/utils';

import type { Locale } from '@qafiyah/config';
import type { MouseEvent } from 'react';

const RANDOM_POEM_HREF = '/poems/random';

type RandomPoemStatus =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'error' };

export function RandomPoemButton({ locale = 'ar' }: { readonly locale?: Locale | undefined }) {
  const chrome = messagesFor(locale).chrome;
  const [status, setStatus] = useState<RandomPoemStatus>({ kind: 'idle' });

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setStatus({ kind: 'idle' });
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  const handleClick = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    if (status.kind === 'loading') return;
    captureEvent('random_poem_requested');
    setStatus({ kind: 'loading' });
    const result = await fetchRandomPoemSlugWithRetry(WEB_API_PROXY_PREFIX);
    if (result.isErr()) {
      console.error('fetchRandomPoemSlug failed', result.error);
      reportError('fetchRandomPoemSlug failed', result.error, {
        feature: 'random-poem',
        tags: { surface: 'client', kind: result.error.kind },
      });
      setStatus({ kind: 'error' });
      return;
    }
    window.location.href = localized(locale, poemUrl(result.value));
  };

  const isLoading = status.kind === 'loading';

  return (
    <a
      href={localized(locale, RANDOM_POEM_HREF)}
      onClick={(event) => {
        void handleClick(event);
      }}
      aria-busy={isLoading}
      aria-label={chrome.randomPoem}
      className={cn(textLinkVariants({ variant: 'nav' }), 'ms-auto -me-1 px-1 whitespace-nowrap')}
    >
      {match(status)
        .with({ kind: 'error' }, () => (
          <span className="text-danger">{chrome.randomPoemFailed}</span>
        ))
        .with({ kind: 'loading' }, () => (
          <Icon icon={Loader2} size="sm" className="motion-safe:animate-spin" />
        ))
        .with({ kind: 'idle' }, () => <span>{chrome.randomPoem}</span>)
        .exhaustive()}
    </a>
  );
}

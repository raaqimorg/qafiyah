'use client';

import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { match } from 'ts-pattern';

import { isPlainClick } from '@/components/is-plain-click';
import { Icon } from '@/components/ui/icon';
import { textLinkVariants } from '@/components/ui/text-link';
import { captureEvent } from '@/lib/analytics/capture-event';
import { WEB_API_PROXY_PREFIX } from '@/lib/api/browser-client';
import { fetchRandomPoemSlug } from '@/lib/api/random-poem';
import { cn } from '@/lib/class-names';
import { pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';
import { reportError } from '@/lib/observability/report-error';
import { poemUrl } from '@/lib/urls';

import type { Locale } from '@qafiyah/config';
import type { MouseEvent } from 'react';

const RANDOM_POEM_HREF = '/poems/random';

type RandomPoemStatus =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'error' };

export function RandomPoemButton({ locale = 'ar' }: { readonly locale?: Locale | undefined }) {
  const [status, setStatus] = useState<RandomPoemStatus>({ kind: 'idle' });

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setStatus({ kind: 'idle' });
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  const handleClick = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    if (status.kind === 'loading') return;
    captureEvent('random_poem_requested');
    setStatus({ kind: 'loading' });
    const result = await fetchRandomPoemSlug(WEB_API_PROXY_PREFIX);
    if (result.isErr()) {
      console.error('fetchRandomPoemSlug failed', result.error);
      reportError('fetchRandomPoemSlug failed', result.error, {
        feature: 'random-poem',
        tags: { surface: 'client', error_kind: result.error.kind },
      });
      setStatus({ kind: 'error' });
      return;
    }
    window.location.href = pathForLocale(locale, poemUrl(result.value));
  };

  return (
    <RandomPoemLink
      locale={locale}
      status={status}
      onClick={(event) => {
        void handleClick(event);
      }}
    />
  );
}

type RandomPoemLinkProps = {
  readonly locale: Locale;
  readonly status: RandomPoemStatus;
  readonly onClick: (event: MouseEvent<HTMLAnchorElement>) => void;
};

export function RandomPoemLink({ locale, status, onClick }: RandomPoemLinkProps) {
  const layout = messagesFor(locale).layout;
  return (
    <>
      <a
        href={pathForLocale(locale, RANDOM_POEM_HREF)}
        onClick={onClick}
        className={cn(
          textLinkVariants({ variant: 'nav' }),
          '-ms-2 px-2 whitespace-nowrap sm:-ms-3 sm:px-3'
        )}
      >
        {match(status)
          .with({ kind: 'error' }, () => (
            <span className="text-danger">{layout.randomPoemFailed}</span>
          ))
          .with({ kind: 'loading' }, () => (
            <span className="relative inline-grid place-items-center">
              <span className="invisible">{layout.randomPoem}</span>
              <Icon icon={Loader2} size="sm" className="absolute motion-safe:animate-spin" />
              <span className="sr-only">{layout.randomPoem}</span>
            </span>
          ))
          .with({ kind: 'idle' }, () => <span>{layout.randomPoem}</span>)
          .exhaustive()}
      </a>
      <span role="status" className="sr-only">
        {status.kind === 'error' ? layout.randomPoemFailed : ''}
      </span>
    </>
  );
}

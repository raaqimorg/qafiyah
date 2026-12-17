import { useEffect, useState } from 'react';
import * as v from 'valibot';

import { IslandErrorBoundary } from '@/components/island-error-boundary';
import { Button } from '@/components/ui/button';
import {
  OPEN_CONSENT_EVENT,
  readConsentChoice,
  readConsentRequired,
  saveConsentChoice,
  saveConsentRequired,
} from '@/lib/analytics/consent-choice';
import { trackEvent } from '@/lib/analytics/track-event';
import { pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';
import { HEADING } from '@/styles/design-tokens';
import { DEFAULT_LOCALE, LOCALES, type Locale } from '@qafiyah/config';

import type { ConsentChoice } from '@/lib/analytics/consent';

const consentResponse = v.object({ required: v.boolean() });

async function consentRequired(): Promise<boolean> {
  const saved = readConsentRequired();
  if (saved !== null) return saved;
  try {
    const response = await fetch('/api/consent');
    if (!response.ok) return false;
    const parsed = v.safeParse(consentResponse, await response.json());
    if (!parsed.success) return false;
    saveConsentRequired(parsed.output.required);
    return parsed.output.required;
  } catch {
    return false;
  }
}

function Banner({ locale }: { readonly locale: Locale }) {
  const consent = messagesFor(locale).layout.consent;
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const open = () => setIsOpen(true);
    window.addEventListener(OPEN_CONSENT_EVENT, open);
    const askWhereRequired = async () => {
      if (await consentRequired()) setIsOpen(true);
    };
    if (readConsentChoice() === null) void askWhereRequired();
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, open);
  }, []);

  if (!isOpen) return null;

  const choices: readonly ConsentChoice[] =
    LOCALES[locale].dir === 'rtl' ? ['granted', 'denied'] : ['denied', 'granted'];

  const choose = (choice: ConsentChoice) => {
    saveConsentChoice(choice);
    trackEvent('consent_choice', { choice });
    setIsOpen(false);
  };

  return (
    <section
      aria-label={consent.label}
      className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-(--container-form) flex-col gap-3 rounded-lg border border-border bg-surface-raised p-4 shadow-overlay sm:inset-x-auto sm:end-6 sm:bottom-[calc(1.5rem+env(safe-area-inset-bottom))] sm:mx-0 sm:w-96"
    >
      <h2 className={HEADING.section}>{consent.label}</h2>
      <p className="text-caption text-text">
        {consent.text}{' '}
        <a href={pathForLocale(locale, '/privacy')} className="underline underline-offset-4">
          {consent.privacy}
        </a>
      </p>
      <div className="grid grid-cols-2 gap-2">
        {choices.map((choice) => (
          <Button key={choice} variant="outline" onClick={() => choose(choice)}>
            {choice === 'granted' ? consent.accept : consent.decline}
          </Button>
        ))}
      </div>
    </section>
  );
}

export function ConsentBanner({
  locale = DEFAULT_LOCALE,
}: {
  readonly locale?: Locale | undefined;
}) {
  return (
    <IslandErrorBoundary feature="consent-banner" fallback={null}>
      <Banner locale={locale} />
    </IslandErrorBoundary>
  );
}

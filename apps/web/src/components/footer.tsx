import { ChevronUp } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { cardVariants } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { textLinkVariants } from '@/components/ui/text-link';
import { localized, messagesFor } from '@/lib/i18n/page';
import { githubUrl, xProfileUrl } from '@/lib/urls';
import { cn } from '@/lib/utils';

import { IslandErrorBoundary } from './island-error-boundary';
import { RandomPoemButton } from './random-poem-button';

import type { Locale } from '@qafiyah/config';

const FOOTER_LINK = cn(textLinkVariants({ variant: 'nav' }), 'px-2 sm:px-3');

type FooterLink = { readonly href: string; readonly name: string; readonly external: boolean };

function footerLinks(locale: Locale): readonly FooterLink[] {
  const footer = messagesFor(locale).chrome.footer;
  return [
    { href: xProfileUrl(), name: footer.x, external: true },
    { href: githubUrl(), name: footer.github, external: true },
    { href: localized(locale, '/about'), name: footer.about, external: false },
    { href: localized(locale, '/sponsorship'), name: footer.sponsorship, external: false },
    { href: localized(locale, '/developers'), name: footer.developers, external: false },
    { href: localized(locale, '/privacy'), name: footer.privacy, external: false },
    { href: localized(locale, '/terms'), name: footer.terms, external: false },
  ];
}

function LinkAnchor({
  link,
  className,
}: {
  readonly link: FooterLink;
  readonly className: string;
}) {
  return (
    <a
      href={link.href}
      target={link.external ? '_blank' : undefined}
      rel={link.external ? 'noopener noreferrer' : undefined}
      className={className}
    >
      {link.name}
    </a>
  );
}

function LinksMenu({
  label,
  links,
}: {
  readonly label: string;
  readonly links: readonly FooterLink[];
}) {
  const [isOpen, setOpen] = useState(false);
  const panelId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!(
        event.target instanceof Node && containerRef.current?.contains(event.target) === true
      )) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => setOpen((open) => !open)}
        className={cn(FOOTER_LINK, 'group -ms-2 gap-1')}
      >
        {label}
        <Icon
          icon={ChevronUp}
          size="sm"
          className="group-aria-expanded:rotate-180 motion-safe:transition-transform"
        />
      </button>
      <ul
        id={panelId}
        hidden={!isOpen}
        className={cn(
          cardVariants({ variant: 'popover' }),
          'absolute start-0 bottom-full z-20 mb-1 min-w-44 p-1'
        )}
      >
        {links.map((link) => (
          <li key={link.href}>
            <LinkAnchor
              link={link}
              className={cn(
                FOOTER_LINK,
                'flex w-full justify-start rounded-sm px-3 hover:bg-surface-hover active:bg-surface-hover'
              )}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Separator() {
  return (
    <span className="text-text-subtle" aria-hidden="true">
      •
    </span>
  );
}

export function Footer({
  className,
  locale = 'ar',
}: {
  className?: string;
  locale?: Locale | undefined;
}) {
  const footer = messagesFor(locale).chrome.footer;
  const links = footerLinks(locale);
  return (
    <IslandErrorBoundary feature="footer" fallback={null}>
      <footer
        className={cn(
          'relative flex w-full flex-wrap items-center justify-between gap-x-4 py-4 text-caption text-text-muted in-data-[in-app-browser=x]:pb-14 sm:text-micro md:text-caption xl:text-body',
          className
        )}
      >
        <nav aria-label={footer.label} className="lg:hidden">
          <LinksMenu label={footer.links} links={links} />
        </nav>
        <nav aria-label={footer.label} className="hidden flex-wrap items-center gap-1 lg:flex">
          {links.map((link, index) => (
            <span key={link.href} className="contents">
              {index > 0 && <Separator />}
              <LinkAnchor link={link} className={cn(FOOTER_LINK, index === 0 && 'lg:-ms-3')} />
            </span>
          ))}
        </nav>
        <RandomPoemButton locale={locale} />
      </footer>
    </IslandErrorBoundary>
  );
}

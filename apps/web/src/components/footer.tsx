import { githubUrl, xProfileUrl } from '@/lib/urls';
import { cn } from '@/lib/utils';

import { IslandErrorBoundary } from './island-error-boundary';
import { RandomPoemButton } from './random-poem-button';

function Separator({ className }: { readonly className?: string }) {
  return (
    <span className={cn('text-text-subtle', className)} aria-hidden="true">
      •
    </span>
  );
}

export function Footer({ className }: { className?: string }) {
  return (
    <IslandErrorBoundary feature="footer" fallback={null}>
      <footer
        className={cn(
          'relative flex w-full flex-wrap items-center justify-between gap-x-4 py-4 text-xs text-text-muted in-data-[in-app-browser=x]:pb-14 xxs:text-sm md:text-base xl:text-lg',
          className
        )}
      >
        <nav className="flex items-center md:gap-1">
          <a
            href={xProfileUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="-mr-3 inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 transition-colors hover:text-text focus-visible:ring-1 focus-visible:ring-text focus-visible:outline-none"
          >
            تويتر
          </a>
          <Separator />
          <a
            href={githubUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 transition-colors hover:text-text focus-visible:ring-1 focus-visible:ring-text focus-visible:outline-none"
          >
            قتهب
          </a>
          <Separator />
          <a
            href="/about"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 transition-colors hover:text-text focus-visible:ring-1 focus-visible:ring-text focus-visible:outline-none"
          >
            من نحن
          </a>
          <Separator />
          <a
            href="/sponsorship"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 transition-colors hover:text-text focus-visible:ring-1 focus-visible:ring-text focus-visible:outline-none"
          >
            الرعاية
          </a>
          <Separator className="hidden lg:inline" />
          <a
            href="/developers"
            className="hidden min-h-11 min-w-11 items-center justify-center rounded-md px-3 transition-colors hover:text-text focus-visible:ring-1 focus-visible:ring-text focus-visible:outline-none lg:inline-flex"
          >
            للمطورين
          </a>
        </nav>
        <RandomPoemButton />
      </footer>
    </IslandErrorBoundary>
  );
}

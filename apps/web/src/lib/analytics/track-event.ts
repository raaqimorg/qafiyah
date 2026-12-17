export type EventParams = Readonly<Record<string, string | number | boolean>>;

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

export function trackEvent(name: string, params?: EventParams): void {
  window.gtag?.('event', name, params);
}

export function trackPageView(): void {
  trackEvent('page_view', { page_location: window.location.href, page_title: document.title });
}

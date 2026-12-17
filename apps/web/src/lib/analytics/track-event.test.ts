import { afterEach, describe, expect, it, vi } from 'vitest';

import { trackEvent, trackPageView } from './track-event';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('trackEvent', () => {
  it('sends nothing when the Google tag is not on the page', () => {
    vi.stubGlobal('window', {});
    expect(() => trackEvent('random_poem')).not.toThrow();
  });

  it('sends the event through gtag', () => {
    const gtag = vi.fn();
    vi.stubGlobal('window', { gtag });
    trackEvent('share', { method: 'x' });
    expect(gtag).toHaveBeenCalledWith('event', 'share', { method: 'x' });
  });
});

describe('trackPageView', () => {
  it('sends the current address and title, since the page changed without a load', () => {
    const gtag = vi.fn();
    vi.stubGlobal('window', { gtag, location: { href: 'https://qafiyah.com/poets/Abcd?meter=x' } });
    vi.stubGlobal('document', { title: 'قصائد' });
    trackPageView();
    expect(gtag).toHaveBeenCalledWith('event', 'page_view', {
      page_location: 'https://qafiyah.com/poets/Abcd?meter=x',
      page_title: 'قصائد',
    });
  });
});

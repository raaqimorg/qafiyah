import { afterEach, describe, expect, it, vi } from 'vitest';

import { CONSENT_REQUIRED_KEY, CONSENT_STORAGE_KEY } from './consent';
import {
  OPEN_CONSENT_EVENT,
  openConsentBanner,
  readConsentChoice,
  readConsentRequired,
  saveConsentChoice,
  saveConsentRequired,
} from './consent-choice';

function stubStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
  return store;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('readConsentChoice', () => {
  it('reads a saved choice', () => {
    stubStorage({ [CONSENT_STORAGE_KEY]: 'denied' });
    expect(readConsentChoice()).toBe('denied');
  });

  it('treats a missing or unknown value as no choice yet', () => {
    stubStorage({ [CONSENT_STORAGE_KEY]: 'maybe' });
    expect(readConsentChoice()).toBeNull();
    stubStorage();
    expect(readConsentChoice()).toBeNull();
  });
});

describe('saveConsentChoice', () => {
  it('saves the choice and tells the Google tag at once', () => {
    const store = stubStorage();
    const gtag = vi.fn();
    vi.stubGlobal('window', { gtag });
    saveConsentChoice('granted');
    expect(store.get(CONSENT_STORAGE_KEY)).toBe('granted');
    expect(gtag).toHaveBeenCalledWith('consent', 'update', { analytics_storage: 'granted' });
  });
});

function stubSessionStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
  return store;
}

function stubCookies(names: readonly string[]) {
  const writes: string[] = [];
  vi.stubGlobal('document', {
    get cookie() {
      return names.map((name) => `${name}=1`).join('; ');
    },
    set cookie(value: string) {
      writes.push(value);
    },
  });
  vi.stubGlobal('location', { hostname: 'qafiyah.com' });
  return writes;
}

describe('saveConsentChoice on a withdrawal', () => {
  it('deletes the Google Analytics cookies on the page host and its domain', () => {
    stubStorage();
    vi.stubGlobal('window', {});
    const writes = stubCookies(['_ga', '_ga_V1K1FNY8WF', 'other']);
    saveConsentChoice('denied');
    expect(writes).toEqual([
      '_ga=; max-age=0; path=/',
      '_ga=; max-age=0; path=/; domain=qafiyah.com',
      '_ga_V1K1FNY8WF=; max-age=0; path=/',
      '_ga_V1K1FNY8WF=; max-age=0; path=/; domain=qafiyah.com',
    ]);
  });

  it('keeps the cookies when the visitor allows', () => {
    stubStorage();
    vi.stubGlobal('window', {});
    const writes = stubCookies(['_ga']);
    saveConsentChoice('granted');
    expect(writes).toEqual([]);
  });
});

describe('readConsentRequired', () => {
  it('reads the answer saved for this session', () => {
    stubSessionStorage({ [CONSENT_REQUIRED_KEY]: 'true' });
    expect(readConsentRequired()).toBe(true);
    stubSessionStorage({ [CONSENT_REQUIRED_KEY]: 'false' });
    expect(readConsentRequired()).toBe(false);
  });

  it('asks again when the session holds no answer or an unknown one', () => {
    stubSessionStorage();
    expect(readConsentRequired()).toBeNull();
    stubSessionStorage({ [CONSENT_REQUIRED_KEY]: 'yes' });
    expect(readConsentRequired()).toBeNull();
  });

  it('asks again when the browser blocks session storage', () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
    });
    expect(readConsentRequired()).toBeNull();
  });
});

describe('saveConsentRequired', () => {
  it('keeps the answer for the session only', () => {
    const store = stubSessionStorage();
    saveConsentRequired(false);
    expect(store.get(CONSENT_REQUIRED_KEY)).toBe('false');
  });

  it('ignores a browser that blocks session storage', () => {
    vi.stubGlobal('sessionStorage', {
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(() => saveConsentRequired(true)).not.toThrow();
  });
});

describe('openConsentBanner', () => {
  it('asks the banner to open through a window event', () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal('window', { dispatchEvent });
    openConsentBanner();
    expect(dispatchEvent.mock.calls[0]?.[0]).toMatchObject({ type: OPEN_CONSENT_EVENT });
  });
});

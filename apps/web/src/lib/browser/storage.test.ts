import { afterEach, describe, expect, it, vi } from 'vitest';

import { getLocalStorage } from './storage';

describe('getLocalStorage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the window storage when the browser allows it', () => {
    const storage = { getItem: () => null };
    vi.stubGlobal('window', { localStorage: storage });
    expect(getLocalStorage()).toBe(storage);
  });

  it('returns nothing when reading localStorage throws a SecurityError', () => {
    vi.stubGlobal('window', {
      get localStorage(): Storage {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
    });
    expect(getLocalStorage()).toBeUndefined();
  });

  it('returns nothing on the server, where there is no window', () => {
    expect(getLocalStorage()).toBeUndefined();
  });
});

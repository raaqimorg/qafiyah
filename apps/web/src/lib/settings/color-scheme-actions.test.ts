import { afterEach, describe, expect, it, vi } from 'vitest';

function storageWith(colorScheme: string | null): Pick<Storage, 'getItem' | 'setItem'> {
  const values = new Map<string, string>();
  if (colorScheme !== null) {
    values.set('qafiyah:settings', JSON.stringify({ v: 2, colorScheme: colorScheme }));
  }
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

function pageShowing(isDark: boolean) {
  const classes = new Set(isDark ? ['dark'] : []);
  return {
    documentElement: {
      classList: {
        contains: (name: string) => classes.has(name),
        toggle: (name: string, force: boolean) => {
          if (force) classes.add(name);
          else classes.delete(name);
          return force;
        },
      },
      style: {},
    },
    querySelector: () => null,
  };
}

async function freshModules(options: { readonly stored: string | null; readonly dark: boolean }) {
  vi.resetModules();
  vi.stubGlobal('window', {
    localStorage: storageWith(options.stored),
    matchMedia: () => ({ matches: false }),
    addEventListener: () => {},
  });
  const page = pageShowing(options.dark);
  vi.stubGlobal('document', page);
  const actions = await import('./color-scheme-actions');
  const store = await import('./settings-store');
  return { ...actions, ...store, page };
}

describe('setColorScheme', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('turns a light page dark and saves the choice', async () => {
    const { setColorScheme, getSettings, page } = await freshModules({ stored: null, dark: false });
    setColorScheme('dark');
    expect(getSettings().colorScheme).toBe('dark');
    expect(page.documentElement.classList.contains('dark')).toBe(true);
  });

  it('turns a dark page light', async () => {
    const { setColorScheme, getSettings, page } = await freshModules({
      stored: 'dark',
      dark: true,
    });
    setColorScheme('light');
    expect(getSettings().colorScheme).toBe('light');
    expect(page.documentElement.classList.contains('dark')).toBe(false);
  });

  it('follows the system setting when set to system', async () => {
    const { setColorScheme, getSettings, page } = await freshModules({
      stored: 'dark',
      dark: true,
    });
    setColorScheme('system');
    expect(getSettings().colorScheme).toBe('system');
    expect(page.documentElement.classList.contains('dark')).toBe(false);
  });
});

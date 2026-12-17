import { getLocalStorage } from '@/lib/browser/storage';
import { SITE_THEME_COLOR_DARK_HEX, SITE_THEME_COLOR_HEX } from '@/lib/seo/site';

import { DEFAULT_SETTINGS, type ColorScheme, type Settings } from './settings-schema';
import { readStoredSettings, resolveIsDark, writeStoredSettings } from './settings-storage';

let cache: Settings | null = null;

export function getSettings(): Settings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  if (cache === null) {
    const storage = getLocalStorage();
    cache = storage === undefined ? DEFAULT_SETTINGS : readStoredSettings(storage);
  }
  return cache;
}

export function updateSettings(patch: Partial<Settings>): void {
  cache = { ...getSettings(), ...patch };
  const storage = getLocalStorage();
  if (storage !== undefined) writeStoredSettings(storage, patch);
  if (patch.colorScheme !== undefined) applyColorScheme(patch.colorScheme);
}

function applyColorScheme(colorScheme: ColorScheme): void {
  if (typeof document === 'undefined') return;
  const isDark = resolveIsDark(colorScheme, (query) => window.matchMedia(query));
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark ? SITE_THEME_COLOR_DARK_HEX : SITE_THEME_COLOR_HEX);
}

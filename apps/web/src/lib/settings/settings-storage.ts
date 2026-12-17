import {
  parseSettings,
  serializeSettings,
  SETTINGS_STORAGE_KEY,
  type Settings,
  type ColorScheme,
} from './settings-schema';

export function safeGet(storage: Pick<Storage, 'getItem'>, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSet(storage: Pick<Storage, 'setItem'>, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {}
}

export function readStoredSettings(storage: Pick<Storage, 'getItem'>): Settings {
  return parseSettings(safeGet(storage, SETTINGS_STORAGE_KEY));
}

export function writeStoredSettings(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  patch: Partial<Settings>
): void {
  safeSet(
    storage,
    SETTINGS_STORAGE_KEY,
    serializeSettings(safeGet(storage, SETTINGS_STORAGE_KEY), patch)
  );
}

export function resolveIsDark(
  colorScheme: ColorScheme,
  matchMedia: (query: string) => { readonly matches: boolean }
): boolean {
  if (colorScheme === 'dark') return true;
  if (colorScheme === 'light') return false;
  return matchMedia('(prefers-color-scheme: dark)').matches;
}

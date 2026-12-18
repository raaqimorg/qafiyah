import * as v from 'valibot';

export const SETTINGS_STORAGE_KEY = 'qafiyah:settings';

export const SETTINGS_VERSION = 2;

export type ColorScheme = 'system' | 'light' | 'dark';

export type Settings = {
  readonly colorScheme: ColorScheme;
};

export const DEFAULT_SETTINGS: Settings = {
  colorScheme: 'system',
};

const colorSchemeSchema = v.picklist(['system', 'light', 'dark']);

type StoredRecord = Record<string, unknown>;

function isRecord(value: unknown): value is StoredRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toRecord(raw: string | null | undefined): StoredRecord | null {
  if (raw === null || raw === undefined || raw === '') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function pick<T>(schema: v.GenericSchema<unknown, T>, value: unknown, fallback: T): T {
  const result = v.safeParse(schema, value);
  return result.success ? result.output : fallback;
}

export function parseSettings(raw: string | null): Settings {
  const stored = toRecord(raw);

  if (stored === null) return DEFAULT_SETTINGS;

  const storedColorScheme = storedVersionOf(stored) >= 2 ? stored['colorScheme'] : stored['theme'];

  return {
    colorScheme: pick(colorSchemeSchema, storedColorScheme, DEFAULT_SETTINGS.colorScheme),
  };
}

function storedVersionOf(stored: StoredRecord): number {
  return pick(v.pipe(v.number(), v.integer()), stored['v'], 0);
}

export function serializeSettings(raw: string | null, patch: Partial<Settings>): string {
  const { theme: _theme, ...stored } = toRecord(raw) ?? {};
  const { colorScheme } = parseSettings(raw);

  return JSON.stringify({
    ...stored,
    colorScheme: patch.colorScheme ?? colorScheme,
    v: Math.max(storedVersionOf(stored), SETTINGS_VERSION),
  });
}

import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SETTINGS,
  parseSettings,
  SETTINGS_VERSION,
  serializeSettings,
} from './settings-schema';

describe('parseSettings', () => {
  it('returns defaults when nothing is stored', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('returns defaults for unparseable or non-object JSON', () => {
    expect(parseSettings('{not json')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('"a string"')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('[1,2,3]')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('null')).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips stored values', () => {
    const raw = JSON.stringify({ v: SETTINGS_VERSION, colorScheme: 'dark' });
    expect(parseSettings(raw)).toEqual({ colorScheme: 'dark' });
  });

  it('reads the color scheme that version 1 stored as theme', () => {
    expect(parseSettings(JSON.stringify({ v: 1, theme: 'dark' }))).toEqual({ colorScheme: 'dark' });
  });

  it('falls back to the default for an unknown color scheme', () => {
    const raw = JSON.stringify({ v: SETTINGS_VERSION, colorScheme: 'chartreuse' });
    expect(parseSettings(raw)).toEqual(DEFAULT_SETTINGS);
  });

  it('ignores the font family that older builds saved', () => {
    const raw = JSON.stringify({
      v: SETTINGS_VERSION,
      colorScheme: 'dark',
      fontFamily: 'thmanyah',
    });
    expect(parseSettings(raw)).toEqual({ ...DEFAULT_SETTINGS, colorScheme: 'dark' });
  });

  it('fills in fields that are absent entirely, so new settings can be added later', () => {
    const raw = JSON.stringify({ v: SETTINGS_VERSION });
    expect(parseSettings(raw)).toEqual(DEFAULT_SETTINGS);
  });

  it('ignores the font size and spacing that older builds saved', () => {
    const raw = JSON.stringify({ v: SETTINGS_VERSION, colorScheme: 'dark', poemFontScale: 1.3 });
    expect(parseSettings(raw)).toEqual({ ...DEFAULT_SETTINGS, colorScheme: 'dark' });
  });

  it('still reads known fields written by a newer version', () => {
    const raw = JSON.stringify({
      v: SETTINGS_VERSION + 5,
      colorScheme: 'dark',
      somethingWeHaveNeverHeardOf: { nested: true },
    });
    expect(parseSettings(raw)).toEqual({ ...DEFAULT_SETTINGS, colorScheme: 'dark' });
  });
});

describe('serializeSettings', () => {
  it('writes a versioned object', () => {
    const out = JSON.parse(serializeSettings(null, { colorScheme: 'dark' }));
    expect(out).toEqual({ v: SETTINGS_VERSION, colorScheme: 'dark' });
  });

  it('merges into existing values instead of replacing them', () => {
    const existing = JSON.stringify({
      v: SETTINGS_VERSION,
      colorScheme: 'dark',
      poemFontScale: 1.2,
    });
    const out = JSON.parse(serializeSettings(existing, { colorScheme: 'light' }));
    expect(out).toEqual({ v: SETTINGS_VERSION, colorScheme: 'light', poemFontScale: 1.2 });
  });

  it('preserves keys it does not understand, so a newer build loses nothing', () => {
    const existing = JSON.stringify({
      v: SETTINGS_VERSION,
      colorScheme: 'dark',
      futureSetting: 'keep me',
    });
    const out = JSON.parse(serializeSettings(existing, { colorScheme: 'light' }));
    expect(out.futureSetting).toBe('keep me');
    expect(out.colorScheme).toBe('light');
  });

  it('moves a version 1 theme to colorScheme', () => {
    const out = JSON.parse(serializeSettings(JSON.stringify({ v: 1, theme: 'dark' }), {}));
    expect(out).toEqual({ v: SETTINGS_VERSION, colorScheme: 'dark' });
  });

  it('never downgrades a newer version marker', () => {
    const existing = JSON.stringify({ v: SETTINGS_VERSION + 3, colorScheme: 'dark' });
    const out = JSON.parse(serializeSettings(existing, { colorScheme: 'light' }));
    expect(out.v).toBe(SETTINGS_VERSION + 3);
  });

  it('recovers from corrupt existing data without throwing', () => {
    const out = JSON.parse(serializeSettings('{corrupt', { colorScheme: 'dark' }));
    expect(out).toEqual({ v: SETTINGS_VERSION, colorScheme: 'dark' });
  });
});

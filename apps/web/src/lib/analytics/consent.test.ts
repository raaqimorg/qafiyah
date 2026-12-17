import { describe, expect, it } from 'vitest';

import { needsConsent } from './consent';

describe('needsConsent', () => {
  it('asks visitors from the EU, the UK, and Switzerland', () => {
    expect(needsConsent('DE')).toBe(true);
    expect(needsConsent('gb')).toBe(true);
    expect(needsConsent('CH')).toBe(true);
  });

  it('asks visitors from the rest of the EEA', () => {
    expect(needsConsent('NO')).toBe(true);
    expect(needsConsent('IS')).toBe(true);
    expect(needsConsent('LI')).toBe(true);
  });

  it('asks visitors from EU territories that have their own country code', () => {
    for (const country of ['AX', 'GF', 'GP', 'MF', 'MQ', 'RE', 'YT']) {
      expect(needsConsent(country)).toBe(true);
    }
  });

  it('does not ask anyone else, or a visitor with no known country', () => {
    expect(needsConsent('SA')).toBe(false);
    expect(needsConsent('US')).toBe(false);
    expect(needsConsent(null)).toBe(false);
    expect(needsConsent('')).toBe(false);
    expect(needsConsent('XX')).toBe(false);
    expect(needsConsent('T1')).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import { ar } from './ar';
import { en } from './en';

describe('account messages', () => {
  it('writes the Arabic hourly usage in Arabic-Indic digits', () => {
    expect(ar.account.usageThisHour(0, 500)).toBe('٠ من ٥٠٠ طلب هذه الساعة');
    expect(ar.account.usageThisHour(1234, 1500)).not.toMatch(/[0-9]/);
  });

  it('names every plan in each language instead of showing its slug', () => {
    expect(ar.account.planName('free')).toBe('مجاني');
    expect(en.account.planName('free')).toBe('Free');
    expect(en.account.planName('premium')).toBe('Premium');
    expect(en.account.planName('enterprise')).toBe('Enterprise');
    expect(ar.account.planName('premium')).toBe('مميز');
    expect(ar.account.planName('enterprise')).toBe('مؤسسات');
  });

  it('shows an unknown plan slug as it is', () => {
    expect(en.account.planName('custom')).toBe('custom');
  });
});

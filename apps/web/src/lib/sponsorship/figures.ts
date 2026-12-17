import { SPONSORSHIP_PACKAGES } from '@/lib/sponsorship/packages';
import SPONSORSHIP_STATS from '@/lib/sponsorship/stats.json';

const { google, posthog } = SPONSORSHIP_STATS;

const pricesPerDay = SPONSORSHIP_PACKAGES.map(
  (sponsorshipPackage) => sponsorshipPackage.priceUsd / sponsorshipPackage.days
);
export const FULL_PRICE_PER_DAY = Math.max(...pricesPerDay);
export const BEST_PRICE_PER_DAY = Math.min(...pricesPerDay);
export const PEAK_WEEKLY_CLICKS = Math.max(...google.weeklyClicks.value);
export const LAST_WEEKLY_CLICKS = google.weeklyClicks.value.at(-1) ?? 0;
export const UPDATED_AT = new Date(SPONSORSHIP_STATS.updatedAt);

export function roundedDown(count: number): number {
  const step = 10 ** (Math.floor(Math.log10(count)) - 1);
  return Math.floor(count / step) * step;
}

export function countryShares(): readonly { readonly code: string; readonly share: number }[] {
  return posthog.topCountries.value.map((country) => ({
    code: country.code,
    share: country.visitors / posthog.arabVisitors.value,
  }));
}

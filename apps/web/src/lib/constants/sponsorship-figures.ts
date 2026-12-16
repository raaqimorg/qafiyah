import { SPONSORSHIP_PLANS } from '@/lib/constants/sponsorship';
import SPONSORSHIP_STATS from '@/lib/constants/sponsorship-stats.json';

const { google, posthog } = SPONSORSHIP_STATS;

const pricesPerDay = SPONSORSHIP_PLANS.map((plan) => plan.priceUsd / plan.days);
export const fullPricePerDay = Math.max(...pricesPerDay);
export const bestPricePerDay = Math.min(...pricesPerDay);
export const peakWeek = Math.max(...google.weeklyClicks.value);
export const lastWeek = google.weeklyClicks.value.at(-1) ?? 0;
export const updatedAt = new Date(SPONSORSHIP_STATS.updatedAt);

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

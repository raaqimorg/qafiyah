export const CONSENT_STORAGE_KEY = 'qafiyah:analytics-consent';

export const CONSENT_REQUIRED_KEY = 'qafiyah:consent-required';

export const CONSENT_REGIONS = [
  'AT',
  'AX',
  'BE',
  'BG',
  'CH',
  'CY',
  'CZ',
  'DE',
  'DK',
  'EE',
  'ES',
  'FI',
  'FR',
  'GB',
  'GF',
  'GP',
  'GR',
  'HR',
  'HU',
  'IE',
  'IS',
  'IT',
  'LI',
  'LT',
  'LU',
  'LV',
  'MF',
  'MQ',
  'MT',
  'NL',
  'NO',
  'PL',
  'PT',
  'RE',
  'RO',
  'SE',
  'SI',
  'SK',
  'YT',
] as const;

export type ConsentChoice = 'granted' | 'denied';

export function needsConsent(country: string | null): boolean {
  return country !== null && (CONSENT_REGIONS as readonly string[]).includes(country.toUpperCase());
}

import { CONSENT_REQUIRED_KEY, CONSENT_STORAGE_KEY, type ConsentChoice } from './consent';

export const OPEN_CONSENT_EVENT = 'qafiyah:consent-open';

export function readConsentChoice(): ConsentChoice | null {
  try {
    const stored = localStorage.getItem(CONSENT_STORAGE_KEY);
    return stored === 'granted' || stored === 'denied' ? stored : null;
  } catch {
    return null;
  }
}

function deleteAnalyticsCookies(): void {
  const names = document.cookie
    .split(';')
    .map((cookie) => cookie.split('=')[0]?.trim() ?? '')
    .filter((name) => name.startsWith('_ga'));
  for (const name of names) {
    document.cookie = `${name}=; max-age=0; path=/`;
    document.cookie = `${name}=; max-age=0; path=/; domain=${location.hostname}`;
  }
}

export function saveConsentChoice(choice: ConsentChoice): void {
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, choice);
  } catch {}
  window.gtag?.('consent', 'update', { analytics_storage: choice });
  if (choice === 'denied') deleteAnalyticsCookies();
}

export function readConsentRequired(): boolean | null {
  try {
    const stored = sessionStorage.getItem(CONSENT_REQUIRED_KEY);
    if (stored === 'true') return true;
    if (stored === 'false') return false;
    return null;
  } catch {
    return null;
  }
}

export function saveConsentRequired(required: boolean): void {
  try {
    sessionStorage.setItem(CONSENT_REQUIRED_KEY, String(required));
  } catch {}
}

export function openConsentBanner(): void {
  window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));
}

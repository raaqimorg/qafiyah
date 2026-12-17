import { trackEvent } from '@/lib/analytics/track-event';

import { updateSettings } from './settings-store';

import type { ColorScheme } from './settings-schema';

export function setColorScheme(colorScheme: ColorScheme): void {
  updateSettings({ colorScheme });
  trackEvent('setting_change', { setting: 'color_scheme', value: colorScheme });
}

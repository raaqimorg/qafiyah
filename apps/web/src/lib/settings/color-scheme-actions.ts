import { captureEvent } from '@/lib/analytics/capture-event';

import { updateSettings } from './settings-store';

import type { ColorScheme } from './settings-schema';

export function setColorScheme(colorScheme: ColorScheme): void {
  updateSettings({ colorScheme });
  captureEvent('setting_changed', { setting: 'color_scheme', value: colorScheme });
}

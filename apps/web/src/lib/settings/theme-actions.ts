import { captureEvent } from '@/lib/analytics/capture-event';

import { updateSettings } from './settings-store';

import type { Theme } from './settings-schema';

export function setTheme(theme: Theme): void {
  updateSettings({ theme });
  captureEvent('setting_changed', { setting: 'color_scheme', value: theme });
}

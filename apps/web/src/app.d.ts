import type { Locale } from '@qafiyah/config';

declare global {
  namespace App {
    interface Locals {
      requestTimed?: boolean;
      locale?: Locale;
    }
  }
}

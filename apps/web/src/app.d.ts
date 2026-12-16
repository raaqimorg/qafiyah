/// <reference types="astro/client" />

import type { Locale } from '@qafiyah/config';

declare global {
  namespace App {
    interface Locals {
      isRequestTimed?: boolean;
      locale?: Locale;
    }
  }
}

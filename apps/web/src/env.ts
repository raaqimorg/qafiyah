import { defineEnv } from 'envin';
import * as v from 'valibot';

import { DEV_WEB_PORT, PRODUCTION_API_URL, PRODUCTION_DOMAIN } from '@qafiyah/config';

const rawEnv =
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- import.meta carries Vite env types that are not visible to tsc here
  (import.meta as unknown as { env: Record<string, string | boolean | number | undefined> }).env;

const parsedEnv = defineEnv({
  clientPrefix: 'PUBLIC_',
  client: {
    PUBLIC_API_URL: v.optional(v.pipe(v.string(), v.url())),
    PUBLIC_SENTRY_RELEASE: v.optional(v.string()),
  },
  env: rawEnv,
});

export const env = {
  PUBLIC_API_URL: parsedEnv.PUBLIC_API_URL,
  PUBLIC_SENTRY_RELEASE: parsedEnv.PUBLIC_SENTRY_RELEASE,
  DEV: rawEnv['DEV'] === true,
};

const DEV_WEB_URL = `http://localhost:${DEV_WEB_PORT}`;

export const IS_DEV = env.DEV;
export const IS_RELEASE = (env.PUBLIC_SENTRY_RELEASE ?? '') !== '';
export const PUBLIC_API_URL = env.PUBLIC_API_URL ?? PRODUCTION_API_URL;
export const SITE_URL = IS_DEV ? DEV_WEB_URL : `https://${PRODUCTION_DOMAIN}`;

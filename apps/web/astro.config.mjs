import node from '@astrojs/node';
import react from '@astrojs/react';
// oxlint-disable-next-line import/default
import sentry from '@sentry/astro/integration';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, fontProviders } from 'astro/config';

const PROD_SITE_URL = 'https://qafiyah.com';
const DEV_WEB_PORT = 4321;

const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN || undefined;

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  site: PROD_SITE_URL,
  security: { allowedDomains: [{ hostname: new URL(PROD_SITE_URL).hostname, protocol: 'https' }] },
  server: { port: Number(process.env.WEB_PORT ?? DEV_WEB_PORT) },
  build: { inlineStylesheets: 'always' },
  prefetch: false,
  devToolbar: { enabled: false },
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Amiri',
      cssVariable: '--font-amiri',
      fallbacks: ['Amiri Fallback Times', 'Amiri Fallback Noto', 'serif'],
      optimizedFallbacks: false,
      display: 'swap',
      options: {
        variants: [
          { weight: 400, style: 'normal', src: ['./src/assets/fonts/Amiri-Regular-400.woff2'] },
          { weight: 700, style: 'normal', src: ['./src/assets/fonts/Amiri-Bold-700.woff2'] },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: 'Qafiyah Thousands Separator',
      cssVariable: '--font-thousands-separator',
      fallbacks: [],
      unicodeRange: ['U+066C'],
      options: {
        variants: [
          { weight: 400, style: 'normal', src: ['./src/assets/fonts/Amiri-Regular-400.woff2'] },
          { weight: 700, style: 'normal', src: ['./src/assets/fonts/Amiri-Bold-700.woff2'] },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: 'Thmanyah Serif Text',
      cssVariable: '--font-thmanyah',
      fallbacks: ['serif'],
      display: 'fallback',
      options: {
        variants: [
          {
            weight: 400,
            style: 'normal',
            src: ['./src/assets/fonts/ThmanyahSerifText-Regular-400.woff2'],
          },
          {
            weight: 700,
            style: 'normal',
            src: ['./src/assets/fonts/ThmanyahSerifText-Bold-700.woff2'],
          },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: 'Scheherazade New',
      cssVariable: '--font-scheherazade',
      fallbacks: ['serif'],
      display: 'fallback',
      options: {
        variants: [
          {
            weight: 400,
            style: 'normal',
            src: ['./src/assets/fonts/ScheherazadeNew-Regular-400.woff2'],
          },
          {
            weight: 700,
            style: 'normal',
            src: ['./src/assets/fonts/ScheherazadeNew-Bold-700.woff2'],
          },
        ],
      },
    },
  ],
  integrations: [
    react(),
    sentry({
      org: 'qafiyah',
      project: 'javascript-astro',
      authToken: sentryAuthToken,
      autoInstrumentation: { requestHandler: false },
      sourcemaps: { disable: !sentryAuthToken },
      errorHandler: sentryAuthToken
        ? (error) => {
            throw error;
          }
        : undefined,
    }),
  ],
  trailingSlash: 'never',
  vite: {
    build: { target: ['chrome93', 'edge93', 'firefox92', 'safari15.4'] },
    plugins: [tailwindcss()],
    optimizeDeps: {
      include: ['@tanstack/react-query', 'nuqs', 'nuqs/adapters/react'],
    },
  },
});

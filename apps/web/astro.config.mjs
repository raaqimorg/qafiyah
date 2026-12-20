import { unified } from '@astrojs/markdown-remark';
import node from '@astrojs/node';
import react from '@astrojs/react';
// oxlint-disable-next-line import/default
import sentry from '@sentry/astro/integration';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, fontProviders } from 'astro/config';
import rehypeExternalLinks from 'rehype-external-links';

const PRODUCTION_SITE_URL = 'https://qafiyah.com';
const DEV_WEB_PORT = 4321;

const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN || undefined;

const arrowPath = (d) => ({ type: 'element', tagName: 'path', properties: { d }, children: [] });

const NEW_TAB_SVG = {
  type: 'element',
  tagName: 'svg',
  properties: {
    xmlns: 'http://www.w3.org/2000/svg',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    ariaHidden: 'true',
    className: [
      'ms-0.5',
      'inline-block',
      'size-(--icon-xs)',
      'shrink-0',
      'align-[-0.125em]',
      'rtl:-scale-x-100',
    ],
  },
  children: [arrowPath('M7 7h10v10'), arrowPath('M7 17 17 7')],
};

const NEW_TAB_ARROW = {
  type: 'element',
  tagName: 'span',
  properties: { className: ['whitespace-nowrap'] },
  children: [{ type: 'text', value: '\u2060' }, NEW_TAB_SVG],
};

export default defineConfig({
  output: 'server',
  markdown: {
    processor: unified({
      rehypePlugins: [
        [
          rehypeExternalLinks,
          {
            target: '_blank',
            rel: ['noopener', 'noreferrer'],
            properties: { ariaDescribedBy: 'new-tab-note' },
            content: NEW_TAB_ARROW,
          },
        ],
      ],
    }),
  },
  adapter: node({ mode: 'standalone' }),
  site: PRODUCTION_SITE_URL,
  security: {
    allowedDomains: [{ hostname: new URL(PRODUCTION_SITE_URL).hostname, protocol: 'https' }],
  },
  server: { port: Number(process.env.WEB_PORT ?? DEV_WEB_PORT) },
  prefetch: false,
  devToolbar: { enabled: false },
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'IBM Plex Sans Arabic',
      cssVariable: '--font-plex',
      fallbacks: ['sans-serif'],
      display: 'swap',
      options: {
        variants: [400, 700].flatMap((weight) => [
          {
            weight,
            style: 'normal',
            unicodeRange: [
              'U+0600-06FF',
              'U+0750-077F',
              'U+0870-088E',
              'U+0890-0891',
              'U+0897-08E1',
              'U+08E3-08FF',
              'U+200C-200E',
              'U+2010-2011',
              'U+204F',
              'U+2E41',
              'U+FB50-FDFF',
              'U+FE70-FE74',
              'U+FE76-FEFC',
            ],
            src: [
              `@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-${weight}-normal.woff2`,
            ],
          },
          {
            weight,
            style: 'normal',
            unicodeRange: [
              'U+0000-00FF',
              'U+0131',
              'U+0152-0153',
              'U+02BB-02BC',
              'U+02C6',
              'U+02DA',
              'U+02DC',
              'U+0304',
              'U+0308',
              'U+0329',
              'U+2000-206F',
              'U+20AC',
              'U+2122',
              'U+2191',
              'U+2193',
              'U+2212',
              'U+2215',
              'U+FEFF',
              'U+FFFD',
            ],
            src: [
              `@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-latin-${weight}-normal.woff2`,
            ],
          },
        ]),
      },
    },
    {
      provider: fontProviders.local(),
      name: 'Source Serif 4',
      cssVariable: '--font-source-serif',
      fallbacks: ['serif'],
      display: 'swap',
      options: {
        variants: [400, 700].map((weight) => ({
          weight,
          style: 'normal',
          src: [`@fontsource/source-serif-4/files/source-serif-4-latin-${weight}-normal.woff2`],
        })),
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
      bundleSizeOptimizations: { excludeDebugStatements: true },
      sourcemaps: { upload: Boolean(sentryAuthToken), injectDebugIds: Boolean(sentryAuthToken) },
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
    environments: { client: { define: { __SENTRY_TRACING__: false } } },
    optimizeDeps: {
      include: ['@tanstack/react-query', 'nuqs', 'nuqs/adapters/react'],
    },
  },
});

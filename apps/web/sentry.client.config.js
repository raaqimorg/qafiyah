import * as Sentry from '@sentry/astro';

const MEETS_BUILD_TARGET =
  typeof Object.hasOwn === 'function' && typeof Array.prototype.at === 'function';

function isBrowserAutomation(event) {
  const frames = event.exception?.values?.flatMap((value) => value.stacktrace?.frames ?? []) ?? [];
  return frames.some((frame) => frame.function?.startsWith('UtilityScript.'));
}

Sentry.init({
  dsn: 'https://acbece4802d36f6e2904c8d673635c0d@o4511571113148416.ingest.us.sentry.io/4511594177560576',
  enabled: Boolean(import.meta.env.PUBLIC_SENTRY_RELEASE) && MEETS_BUILD_TARGET,
  environment: import.meta.env.DEV ? 'development' : 'production',
  dataCollection: {
    cookies: false,
    urlQueryParams: false,
    frameContextLines: 7,
  },
  allowUrls: [/\/_astro\//],
  ignoreErrors: [
    /^Non-Error promise rejection captured with value: .{0,3}$/,
    /Object Not Found Matching Id/,
    /View transition was skipped because document visibility state is hidden/,
    /Transition was aborted because of invalid state/,
    /__firefox__/,
    /__gCrWeb/,
    /window\.webkit\.messageHandlers/,
    /currentInset/,
    /jsReceiveMessages/,
    /WebViewJavascriptBridge/,
    /xbrowser is not defined/,
    /ibFindAllVideos/,
    /appHotStart/,
    /runtime\.sendMessage/,
    /Unexpected token '<'/,
    /Importing a module script failed/,
    /Failed to fetch dynamically imported module/,
    /error loading dynamically imported module/,
    /module script failed to load/,
  ],
  beforeSend: (event) => {
    if (event.request?.url) {
      event.request.url = event.request.url.split('?')[0];
    }
    return isBrowserAutomation(event) ? null : event;
  },
});

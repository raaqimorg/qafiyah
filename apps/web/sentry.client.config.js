import * as Sentry from '@sentry/astro';

const LOW_SIGNAL_REJECTION_MAX_LENGTH = 3;

const MEETS_BUILD_TARGET =
  typeof Object.hasOwn === 'function' && typeof Array.prototype.at === 'function';

function isLowSignalRejection(event) {
  const values = event.exception?.values;
  if (!values || values.length === 0) {
    return false;
  }
  return values.every((value) => {
    const isUnhandledRejection = value.mechanism?.type === 'onunhandledrejection';
    const hasNoStack = (value.stacktrace?.frames?.length ?? 0) === 0;
    const message = value.value?.trim() ?? '';
    return isUnhandledRejection && hasNoStack && message.length <= LOW_SIGNAL_REJECTION_MAX_LENGTH;
  });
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
    return isLowSignalRejection(event) ? null : event;
  },
});

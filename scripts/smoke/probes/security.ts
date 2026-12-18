import { Result } from 'effect';

import { redirectsToPath } from '../checks/headers';
import { SEARCH, WEB } from '../target';

import type { Probe, WireHead } from '../types';

const CRLF_PAYLOAD = 'x\r\nSet-Cookie: smoke_crlf=pwned';
const XSS_TAG = '<script>smoke_xss()</script>';
const XSS_ATTR = '" onmouseover="smoke_xss()';

const isHtml = (res: WireHead): boolean => (res.headers.get('content-type') ?? '').includes('html');
const withoutAttributeValues = (html: string): string => html.replaceAll(/="[^"]*"/g, '=""');
const searchQuery = (query: string): string => new URLSearchParams({ q: query }).toString();

export const securityProbes: readonly Probe[] = [
  {
    url: `${SEARCH}?query=${encodeURIComponent(CRLF_PAYLOAD)}`,
    expect: 200,
    note: 'CRLF in query must not split response headers',
    check: (_body, res) =>
      (res.headers.get('set-cookie') ?? '').includes('smoke_crlf')
        ? Result.fail('CRLF injection leaked a Set-Cookie header')
        : Result.succeed(undefined),
  },
  {
    url: `${WEB}/poets?q=${encodeURIComponent(XSS_TAG)}`,
    expect: 301,
    note: 'the Arabic search strips a <script> payload and redirects to the clean page',
    redirect: 'manual',
    expectOn: { prod: 403 },
    checks: [redirectsToPath('/poets')],
  },
  {
    url: `${WEB}/poets?q=${encodeURIComponent(XSS_ATTR)}`,
    expect: 301,
    note: 'the Arabic search strips an attribute-breakout payload and redirects to the clean page',
    redirect: 'manual',
    checks: [redirectsToPath('/poets')],
  },
  {
    url: `${WEB}/en/poets?${searchQuery(XSS_TAG)}`,
    expect: 200,
    note: 'the English search renders a <script> payload as text, never as a tag',
    locale: 'en',
    expectOn: { prod: 403 },
    check: (body, res) =>
      isHtml(res) && withoutAttributeValues(body).includes(XSS_TAG)
        ? Result.fail('SSR reflected an unescaped <script> from the query')
        : Result.succeed(undefined),
  },
  {
    url: `${WEB}/en/poets?${searchQuery(XSS_ATTR)}`,
    expect: 200,
    note: 'the English search escapes an attribute-breakout payload',
    locale: 'en',
    check: (body, res) =>
      isHtml(res) && body.includes('onmouseover="smoke_xss()')
        ? Result.fail('SSR reflected an unescaped attribute-breakout payload')
        : Result.succeed(undefined),
  },
];

import { Result } from 'effect';

import { SEARCH, WEB } from '../target';

import type { Probe, WireHead } from '../types';

const CRLF_PAYLOAD = 'x\r\nSet-Cookie: smoke_crlf=pwned';
const XSS_TAG = '<script>smoke_xss()</script>';
const XSS_ATTR = '" onmouseover="smoke_xss()';

const isHtml = (res: WireHead): boolean => (res.headers.get('content-type') ?? '').includes('html');

export const securityProbes: readonly Probe[] = [
  {
    url: `${SEARCH}?query=${encodeURIComponent(CRLF_PAYLOAD)}`,
    expect: 200,
    note: 'CRLF in query must not split response headers',
    expectOn: { prod: [200, 403] },
    check: (_body, res) =>
      (res.headers.get('set-cookie') ?? '').includes('smoke_crlf')
        ? Result.fail('CRLF injection leaked a Set-Cookie header')
        : Result.succeed(undefined),
  },
  {
    url: `${WEB}/poets?q=${encodeURIComponent(XSS_TAG)}`,
    expect: 200,
    note: 'SSR must escape or strip a <script> payload',
    expectOn: { prod: 403 },
    check: (body, res) =>
      isHtml(res) && body.includes(XSS_TAG)
        ? Result.fail('SSR reflected an unescaped <script> from the query')
        : Result.succeed(undefined),
  },
  {
    url: `${WEB}/poets?q=${encodeURIComponent(XSS_ATTR)}`,
    expect: 200,
    note: 'SSR must escape an attribute-breakout payload',
    expectOn: { prod: [200, 403] },
    check: (body, res) =>
      isHtml(res) && body.includes('onmouseover="smoke_xss()')
        ? Result.fail('SSR reflected an unescaped attribute-breakout payload')
        : Result.succeed(undefined),
  },
];

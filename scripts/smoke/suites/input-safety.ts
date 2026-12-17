import { isHealthy, isStatus } from '../checks/status';
import { GATEWAY_SURFACES } from '../surfaces';
import { WEB } from '../target';

import type { Probe } from '../types';

export const inputSafetyProbes: readonly Probe[] = [
  {
    url: `${WEB}/${'a'.repeat(256)}`,
    note: 'a path segment past NAME_MAX is 414',
    checks: [isStatus(414)],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/%2e%2e/%2e%2e/%2e%2e/etc/passwd`,
    note: 'encoded traversal does not escape',
    checks: [isHealthy],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}//poets`,
    note: 'leading double slash is handled',
    checks: [isHealthy],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/en//poets`,
    note: 'a double slash after the locale is refused',
    checks: [isStatus(400)],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/poets/%5Cexample.test`,
    note: 'an encoded backslash in the path is refused',
    checks: [isStatus(400)],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/poets%2Fx`,
    note: 'an encoded slash in the path is refused',
    checks: [isStatus(400)],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/poets?q=%0d%0aSet-Cookie:x`,
    note: 'crlf in query is neutralized',
    checks: [isHealthy],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/poets?q=%00`,
    note: 'embedded nul is handled',
    checks: [isHealthy],
    surfaces: GATEWAY_SURFACES,
  },
];

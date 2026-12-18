import { isStatus } from '../checks/status';
import { ALL_SURFACES, GATEWAY_SURFACES } from '../surfaces';
import { API, WEB } from '../target';

import type { Probe } from '../types';

export const healthProbes: readonly Probe[] = [
  {
    url: `${API}/healthz`,
    note: 'api healthz is 200',
    host: 'api',
    checks: [isStatus(200)],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/`,
    note: 'the api host root redirects to the docs',
    host: 'api',
    redirect: 'manual',
    checks: [isStatus(302)],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/healthz`,
    note: 'web healthz through nginx',
    host: 'web',
    checks: [isStatus(200)],
    surfaces: GATEWAY_SURFACES,
  },
];

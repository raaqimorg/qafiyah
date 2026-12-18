import { describe, expect, it } from 'vitest';

import { fakeContext } from '@/test/context';

import { GET } from './healthz';

describe('GET /healthz', () => {
  it('answers ok from the Astro server, never from a cache', async () => {
    const response = await GET(fakeContext());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('ok\n');
  });
});

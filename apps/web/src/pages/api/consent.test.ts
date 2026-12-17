import { describe, expect, it } from 'vitest';

import { fakeContext } from '@/test/context';

import { GET } from './consent';

async function required(country?: string): Promise<unknown> {
  const response = await GET(
    fakeContext({
      url: 'https://qafiyah.com/api/consent',
      headers: country === undefined ? {} : { 'cf-ipcountry': country },
    })
  );
  expect(response.headers.get('cache-control')).toBe('no-store');
  return await response.json();
}

describe('GET /api/consent', () => {
  it('asks for consent from a visitor in the EU, the UK, or Switzerland', async () => {
    expect(await required('FR')).toEqual({ required: true });
    expect(await required('GB')).toEqual({ required: true });
  });

  it('does not ask anyone else, nor a request with no country', async () => {
    expect(await required('SA')).toEqual({ required: false });
    expect(await required()).toEqual({ required: false });
  });
});

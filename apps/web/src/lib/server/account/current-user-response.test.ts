import { describe, expect, it } from 'vitest';

import { currentUserResponse } from './current-user-response';

const USER = {
  id: 1,
  email: 'a@b.test',
  displayName: 'A B',
  avatarUrl: 'https://x.test/a.png',
} as const;

describe('currentUserResponse', () => {
  it('is 204 and uncacheable when signed out', async () => {
    const response = currentUserResponse(undefined);
    expect(response.status).toBe(204);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('returns only the display fields, never the id or email', async () => {
    const body = await currentUserResponse(USER).json();
    expect(body).toEqual({ displayName: 'A B', avatarUrl: 'https://x.test/a.png' });
  });

  it('is uncacheable when signed in', () => {
    expect(currentUserResponse(USER).headers.get('cache-control')).toBe('no-store');
  });

  it('falls back to the email when the provider gave no name', async () => {
    const body = await currentUserResponse({ ...USER, displayName: null }).json();
    expect(body).toEqual({ displayName: 'a@b.test', avatarUrl: 'https://x.test/a.png' });
  });
});

import {
  CACHED_USER_STORAGE_KEY,
  type CachedUser,
  readCachedUser,
} from '@/lib/account/cached-user';
import { SIGNED_IN_HINT_COOKIE, signedInHintCookie } from '@/lib/account/signed-in-hint';
import { getLocalStorage } from '@/lib/browser/storage';

import type { CurrentUser } from '@/lib/server/account/current-user-response';

const AVATAR_SIZE_PIXELS = 48;
const AVATAR_RETRY_MILLISECONDS = 5 * 60 * 1000;
const AVATAR_MAX_AGE_MILLISECONDS = 24 * 60 * 60 * 1000;

export type CurrentUserLoad =
  | { readonly kind: 'anonymous' }
  | { readonly kind: 'signed-in'; readonly user: CachedUser }
  | { readonly kind: 'failed' };

function hasSignedInHint(): boolean {
  return document.cookie.split('; ').includes(`${SIGNED_IN_HINT_COOKIE}=1`);
}

function syncSignedInHint(isSignedIn: boolean): void {
  if (hasSignedInHint() !== isSignedIn) document.cookie = signedInHintCookie(isSignedIn);
  const root = document.documentElement;
  if (isSignedIn) root.dataset['user'] ??= 'signed-in';
  else delete root.dataset['user'];
}

function writeCachedUser(user: CachedUser | undefined): void {
  try {
    if (user === undefined) localStorage.removeItem(CACHED_USER_STORAGE_KEY);
    else localStorage.setItem(CACHED_USER_STORAGE_KEY, JSON.stringify(user));
  } catch {}
}

async function fetchAvatarDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) return null;
    const bitmap = await createImageBitmap(await response.blob(), {
      resizeWidth: AVATAR_SIZE_PIXELS,
      resizeHeight: AVATAR_SIZE_PIXELS,
      resizeQuality: 'high',
    });
    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_SIZE_PIXELS;
    canvas.height = AVATAR_SIZE_PIXELS;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
    bitmap.close();
    return canvas.toDataURL('image/webp', 0.9);
  } catch {
    return null;
  }
}

type AvatarFields = Pick<CachedUser, 'avatarData' | 'avatarFetchedAt' | 'avatarFailedAt'>;

function pickAvatar(user: CachedUser): AvatarFields {
  return {
    avatarData: user.avatarData,
    avatarFetchedAt: user.avatarFetchedAt,
    avatarFailedAt: user.avatarFailedAt,
  };
}

function isRecent(time: number | null, maxAgeMilliseconds: number): boolean {
  return time !== null && Date.now() - time < maxAgeMilliseconds;
}

async function loadAvatar(payload: CurrentUser): Promise<CachedUser> {
  if (payload.avatarUrl === null) {
    return { ...payload, avatarData: null, avatarFetchedAt: null, avatarFailedAt: null };
  }
  const storage = getLocalStorage();
  const cached = storage === undefined ? undefined : readCachedUser(storage);
  const previous = cached?.avatarUrl === payload.avatarUrl ? cached : undefined;
  if (previous !== undefined) {
    const fresh =
      previous.avatarData !== null &&
      isRecent(previous.avatarFetchedAt, AVATAR_MAX_AGE_MILLISECONDS);
    if (fresh || isRecent(previous.avatarFailedAt, AVATAR_RETRY_MILLISECONDS)) {
      return { ...payload, ...pickAvatar(previous) };
    }
  }
  const avatarData = await fetchAvatarDataUrl(payload.avatarUrl);
  if (avatarData !== null) {
    return { ...payload, avatarData, avatarFetchedAt: Date.now(), avatarFailedAt: null };
  }
  return {
    ...payload,
    avatarData: previous?.avatarData ?? null,
    avatarFetchedAt: previous?.avatarFetchedAt ?? null,
    avatarFailedAt: Date.now(),
  };
}

async function fetchCurrentUser(): Promise<CurrentUserLoad> {
  if (!hasSignedInHint()) {
    syncSignedInHint(false);
    writeCachedUser(undefined);
    return { kind: 'anonymous' };
  }
  try {
    const response = await fetch('/api/me', { credentials: 'same-origin' });
    // oxlint-disable-next-line typescript/no-unsafe-assignment -- the /api/me response is the app's own typed contract
    const payload: CurrentUser | undefined =
      response.status === 204 ? undefined : await response.json();
    syncSignedInHint(payload !== undefined);
    if (payload === undefined) {
      writeCachedUser(undefined);
      return { kind: 'anonymous' };
    }
    const user = await loadAvatar(payload);
    writeCachedUser(user);
    return { kind: 'signed-in', user };
  } catch {
    const root = document.documentElement;
    if (root.dataset['user'] === 'loading') delete root.dataset['user'];
    return { kind: 'failed' };
  }
}

let pendingLoad: Promise<CurrentUserLoad> | undefined;

export function loadCurrentUser(): Promise<CurrentUserLoad> {
  pendingLoad ??= fetchCurrentUser();
  return pendingLoad;
}

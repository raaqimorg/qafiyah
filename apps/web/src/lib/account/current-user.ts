import {
  CACHED_USER_STORAGE_KEY,
  type CachedUser,
  readCachedUser,
} from '@/lib/account/cached-user';
import { SIGNED_IN_HINT_COOKIE, signedInHintCookie } from '@/lib/account/signed-in-hint';
import { getLocalStorage } from '@/lib/browser/storage';

import type { ViewerPayload } from '@/lib/server/account/current-user-response';

const AVATAR_SIZE_PIXELS = 48;
const AVATAR_RETRY_MILLISECONDS = 5 * 60 * 1000;

export type CurrentUserLoad =
  | { readonly kind: 'anonymous' }
  | { readonly kind: 'signed-in'; readonly user: CachedUser }
  | { readonly kind: 'failed' };

export function hasSignedInHint(): boolean {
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

function pickAvatar(user: CachedUser): Pick<CachedUser, 'avatarData' | 'avatarFailedAt'> {
  return { avatarData: user.avatarData, avatarFailedAt: user.avatarFailedAt };
}

async function loadAvatar(payload: ViewerPayload): Promise<CachedUser> {
  if (payload.avatarUrl === null) return { ...payload, avatarData: null, avatarFailedAt: null };
  const storage = getLocalStorage();
  const previous = storage === undefined ? undefined : readCachedUser(storage);
  if (previous !== undefined && previous.avatarUrl === payload.avatarUrl) {
    if (previous.avatarData !== null) return { ...payload, ...pickAvatar(previous) };
    const failedAt = previous.avatarFailedAt;
    if (failedAt !== null && Date.now() - failedAt < AVATAR_RETRY_MILLISECONDS) {
      return { ...payload, ...pickAvatar(previous) };
    }
  }
  const avatarData = await fetchAvatarDataUrl(payload.avatarUrl);
  return { ...payload, avatarData, avatarFailedAt: avatarData === null ? Date.now() : null };
}

async function fetchCurrentUser(): Promise<CurrentUserLoad> {
  try {
    const response = await fetch('/api/me', { credentials: 'same-origin' });
    // oxlint-disable-next-line typescript/no-unsafe-assignment -- the /api/me response is the app's own typed contract
    const payload: ViewerPayload | undefined =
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
    return { kind: 'failed' };
  }
}

let pendingLoad: Promise<CurrentUserLoad> | undefined;

export function loadCurrentUser(): Promise<CurrentUserLoad> {
  pendingLoad ??= fetchCurrentUser();
  return pendingLoad;
}

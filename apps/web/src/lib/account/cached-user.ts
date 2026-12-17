export const CACHED_USER_STORAGE_KEY = 'qafiyah:current-user';

const AVATAR_DATA = /^data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+$/;

export type CachedUser = {
  readonly displayName: string | null;
  readonly avatarUrl: string | null;
  readonly avatarData: string | null;
  readonly avatarFetchedAt: number | null;
  readonly avatarFailedAt: number | null;
};

export type UserState =
  | { readonly kind: 'pending' }
  | { readonly kind: 'anonymous' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'signed-in'; readonly user: CachedUser };

export function readCachedUser(storage: Pick<Storage, 'getItem'>): CachedUser | undefined {
  try {
    const raw = storage.getItem(CACHED_USER_STORAGE_KEY);
    if (raw === null) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return undefined;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the object check above is the guard, the cast only names the index type
    const fields = parsed as Record<string, unknown>;
    const { displayName, avatarUrl, avatarData, avatarFetchedAt, avatarFailedAt } = fields;
    return {
      displayName: typeof displayName === 'string' ? displayName : null,
      avatarUrl: typeof avatarUrl === 'string' ? avatarUrl : null,
      avatarData:
        typeof avatarData === 'string' && AVATAR_DATA.test(avatarData) ? avatarData : null,
      avatarFetchedAt: typeof avatarFetchedAt === 'number' ? avatarFetchedAt : null,
      avatarFailedAt: typeof avatarFailedAt === 'number' ? avatarFailedAt : null,
    };
  } catch {
    return undefined;
  }
}

export function isAvatarReady(user: CachedUser): boolean {
  return user.avatarUrl === null || user.avatarData !== null || user.avatarFailedAt !== null;
}

export function getInitial(user: Pick<CachedUser, 'displayName'>, fallback = ''): string {
  const name = user.displayName?.trim() ?? '';
  return (name === '' ? fallback.trim() : name).charAt(0).toUpperCase();
}

export function stateFromHint(
  getStorage: () => Pick<Storage, 'getItem'> | undefined,
  hint: string | null
): UserState {
  if (hint === null) return { kind: 'pending' };
  if (hint === 'anonymous') return { kind: 'anonymous' };
  const storage = getStorage();
  const user = storage === undefined ? undefined : readCachedUser(storage);
  if (user === undefined || !isAvatarReady(user)) return { kind: 'loading' };
  return { kind: 'signed-in', user };
}

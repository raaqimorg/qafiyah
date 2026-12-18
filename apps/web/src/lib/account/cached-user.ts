export const CACHED_USER_STORAGE_KEY = 'qafiyah:current-user';

const AVATAR_DATA = /^data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+$/;

export type CachedUser = {
  readonly displayName: string | null;
  readonly avatarUrl: string | null;
  readonly avatarData: string | null;
  readonly avatarFetchedAt: number | null;
  readonly avatarFailedAt: number | null;
};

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

export function getInitial(user: Pick<CachedUser, 'displayName'>, fallback = ''): string {
  const name = user.displayName?.trim() ?? '';
  return (name === '' ? fallback.trim() : name).charAt(0).toUpperCase();
}

type UserRoot = {
  readonly style: Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'>;
  readonly dataset: DOMStringMap;
};

export function showUser(root: UserRoot, user: CachedUser): void {
  root.style.removeProperty('--user-avatar');
  root.style.removeProperty('--user-initial');
  if (user.avatarData === null) {
    const initial = getInitial(user);
    if (initial !== '') root.style.setProperty('--user-initial', JSON.stringify(initial));
  } else {
    root.style.setProperty('--user-avatar', `url("${user.avatarData}")`);
  }
  root.dataset['user'] = 'signed-in';
}

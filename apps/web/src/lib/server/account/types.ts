export type User = {
  readonly id: number;
  readonly email: string;
  readonly displayName: string | null;
  readonly avatarUrl: string | null;
};

export type ApiKeySummary = {
  readonly id: number;
  readonly prefix: string;
  readonly label: string | null;
  readonly createdAt: string;
  readonly lastUsedAt: string | null;
  readonly hourlyRequestCount: number;
};

export type AccountSummary = {
  readonly plan: string;
  readonly hourlyRequestLimit: number;
  readonly perSecondRequestLimit: number;
  readonly hourlyRequestCount: number;
  readonly apiKeys: readonly ApiKeySummary[];
};

export type NewApiKey = {
  readonly value: string;
  readonly prefix: string;
};

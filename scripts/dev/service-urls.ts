import { DEV_POSTGRES_PORT } from '@qafiyah/config';

const DEV_PASSWORD_DEFAULTS = {
  POSTGRES_PASSWORD: 'qafiyah',
  PG_API_PASSWORD: 'qafiyah-dev-pg-reader',
  PG_ACCOUNTS_PASSWORD: 'qafiyah-dev-pg-accounts',
} as const;

export function serviceUrls(env: Readonly<Record<string, string | undefined>>): {
  readonly corpusDatabase: string;
  readonly corpusOwner: string;
  readonly accountsDatabase: string;
} {
  const apiPassword = env['PG_API_PASSWORD'] ?? DEV_PASSWORD_DEFAULTS.PG_API_PASSWORD;
  const owner = env['POSTGRES_PASSWORD'] ?? DEV_PASSWORD_DEFAULTS.POSTGRES_PASSWORD;
  const accounts = env['PG_ACCOUNTS_PASSWORD'] ?? DEV_PASSWORD_DEFAULTS.PG_ACCOUNTS_PASSWORD;
  const corpusDatabaseName = env['POSTGRES_DB'] ?? 'qafiyah';
  return {
    corpusDatabase: `postgresql://qafiyah_api:${apiPassword}@localhost:${DEV_POSTGRES_PORT}/${corpusDatabaseName}`,
    corpusOwner: `postgresql://qafiyah:${owner}@localhost:${DEV_POSTGRES_PORT}/${corpusDatabaseName}`,
    accountsDatabase: `postgresql://qafiyah_accounts:${accounts}@localhost:${DEV_POSTGRES_PORT}/qafiyah_accounts`,
  };
}

import { DEV_POSTGRES_PORT } from '@qafiyah/config';

const DEV_PASSWORD_DEFAULTS = {
  POSTGRES_PASSWORD: 'qafiyah',
  PG_READER_PASSWORD: 'qafiyah-dev-pg-reader',
  PG_ACCOUNTS_PASSWORD: 'qafiyah-dev-pg-accounts',
} as const;

export function serviceUrls(env: Readonly<Record<string, string | undefined>>): {
  readonly database: string;
  readonly databaseOwner: string;
  readonly accounts: string;
} {
  const reader = env['PG_READER_PASSWORD'] ?? DEV_PASSWORD_DEFAULTS.PG_READER_PASSWORD;
  const owner = env['POSTGRES_PASSWORD'] ?? DEV_PASSWORD_DEFAULTS.POSTGRES_PASSWORD;
  const accounts = env['PG_ACCOUNTS_PASSWORD'] ?? DEV_PASSWORD_DEFAULTS.PG_ACCOUNTS_PASSWORD;
  const database = env['POSTGRES_DB'] ?? 'qafiyah';
  return {
    database: `postgresql://qafiyah_api:${reader}@localhost:${DEV_POSTGRES_PORT}/${database}`,
    databaseOwner: `postgresql://qafiyah:${owner}@localhost:${DEV_POSTGRES_PORT}/${database}`,
    accounts: `postgresql://qafiyah_accounts:${accounts}@localhost:${DEV_POSTGRES_PORT}/qafiyah_accounts`,
  };
}

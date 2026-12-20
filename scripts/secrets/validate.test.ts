import { describe, expect, test } from 'bun:test';

import { checkDecryptedValues, checkEncryptedNames } from './validate';

const HEX_A = 'a'.repeat(64);
const HEX_B = 'b'.repeat(64);
const HEX_C = 'c'.repeat(64);
const HEX_D = 'd'.repeat(64);
const HEX_E = 'e'.repeat(64);

const VALID_PROD = [
  'POSTGRES_PASSWORD=postgres-password-0001',
  'PG_API_PASSWORD=api-password-00002',
  'PG_ACCOUNTS_PASSWORD=accounts-password-003',
  'PG_MONITOR_PASSWORD=pg-monitor-password-10',
  'GRAFANA_ADMIN_PASSWORD=grafana-admin-password-12',
  'ENVIRONMENT=production',
  `STATIC_API_KEY_INTERNAL=${HEX_A}`,
  `STATIC_API_KEY_FULL=${HEX_B}`,
  `STATIC_API_KEY_MCP=${HEX_D}`,
  `CURSOR_SECRET=${HEX_E}`,
  'OAUTH_GOOGLE_CLIENT_ID=google-id',
  'OAUTH_GOOGLE_CLIENT_SECRET=google-secret',
  'OAUTH_GITHUB_CLIENT_ID=github-id',
  'OAUTH_GITHUB_CLIENT_SECRET=github-secret',
  `OAUTH_STATE_SECRET=${HEX_C}`,
  'ACCOUNTS_BACKUP_BUCKET=qafiyah-accounts-backups',
  'ACCOUNTS_BACKUP_RECIPIENT=age1qyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqs3290gq',
  'ACCOUNTS_BACKUP_R2_ENDPOINT=https://0123456789abcdef.r2.cloudflarestorage.com',
  'ACCOUNTS_BACKUP_R2_ACCESS_KEY_ID=r2-access-key-id-0007',
  'ACCOUNTS_BACKUP_R2_SECRET_ACCESS_KEY=r2-secret-access-key-08',
  'DATA_R2_ENDPOINT=https://0123456789abcdef.r2.cloudflarestorage.com',
  'DATA_BUCKET=qafiyah-data',
  'DATA_R2_ACCESS_KEY_ID=r2-data-access-key-id-13',
  'DATA_R2_SECRET_ACCESS_KEY=r2-data-secret-access-key-14',
  'CLOUDFLARE_ZONE_ID=0123456789abcdef0123456789abcdef',
  'CLOUDFLARE_CACHE_PURGE_TOKEN=cloudflare-purge-token-09',
  'TELEGRAM_BOT_TOKEN=123456:telegram-bot-token',
  'TELEGRAM_CHAT_ID=-1000000000',
].join('\n');

function withLine(base: string, key: string, value: string | undefined): string {
  const kept = base.split('\n').filter((line) => !line.startsWith(`${key}=`));
  return [...kept, ...(value === undefined ? [] : [`${key}=${value}`])].join('\n');
}

describe('checkDecryptedValues', () => {
  test('a complete prod file has no problems', () => {
    expect(checkDecryptedValues('prod', VALID_PROD)).toEqual([]);
  });

  test('a key set twice is reported with both lines', () => {
    const text = `${VALID_PROD}\nSTATIC_API_KEY_FULL=${HEX_B}`;
    expect(checkDecryptedValues('prod', text)).toContain(
      'STATIC_API_KEY_FULL is set 2 times (lines 8, 29)'
    );
  });

  test('a misspelled key is rejected as unknown', () => {
    const text = `${VALID_PROD}\nAPI_KEY_INTRENAL=x`;
    expect(checkDecryptedValues('prod', text)).toContain(
      'API_KEY_INTRENAL is not a known key (add it to scripts/secrets/schema.ts)'
    );
  });

  test('a required prod key that is missing or empty is reported', () => {
    const text = withLine(VALID_PROD, 'OAUTH_STATE_SECRET', '');
    expect(checkDecryptedValues('prod', text)).toContain('OAUTH_STATE_SECRET is required in prod');
  });

  test('prod requires the data bucket keys', () => {
    const text = withLine(VALID_PROD, 'DATA_R2_ENDPOINT', undefined);
    expect(checkDecryptedValues('prod', text)).toContain('DATA_R2_ENDPOINT is required in prod');
  });

  test('dev does not require prod-only keys', () => {
    expect(checkDecryptedValues('dev', 'POSTGRES_PASSWORD=qafiyah')).toEqual([]);
  });

  test('a key forbidden in an environment is rejected there', () => {
    const text = `${VALID_PROD}\nANONYMOUS_HOURLY_REQUEST_LIMIT=60`;
    expect(checkDecryptedValues('prod', text)).toContain(
      'ANONYMOUS_HOURLY_REQUEST_LIMIT must not be set in prod'
    );
  });

  test('the Telegram alert keys are required in prod', () => {
    const text = withLine(VALID_PROD, 'TELEGRAM_CHAT_ID', undefined);
    expect(checkDecryptedValues('prod', text)).toContain('TELEGRAM_CHAT_ID is required in prod');
  });

  test('the Telegram alert keys are refused in dev, so a dev stack never sends alerts', () => {
    expect(checkDecryptedValues('dev', 'TELEGRAM_BOT_TOKEN=123456:telegram-bot-token')).toContain(
      'TELEGRAM_BOT_TOKEN must not be set in dev'
    );
  });

  test('ENVIRONMENT must be exactly production in prod', () => {
    const text = withLine(VALID_PROD, 'ENVIRONMENT', 'Production');
    expect(checkDecryptedValues('prod', text)).toContain(
      "ENVIRONMENT must be exactly 'production'"
    );
  });

  test('a generated key that is not 64 hex characters is rejected', () => {
    const text = withLine(VALID_PROD, 'STATIC_API_KEY_INTERNAL', 'short');
    expect(checkDecryptedValues('prod', text)).toContain(
      'STATIC_API_KEY_INTERNAL must be 64 lowercase hex characters (openssl rand -hex 32)'
    );
  });

  test('a short password is rejected in prod only', () => {
    const text = withLine(VALID_PROD, 'POSTGRES_PASSWORD', 'qafiyah');
    expect(checkDecryptedValues('prod', text)).toContain(
      'POSTGRES_PASSWORD must be at least 16 characters in prod'
    );
    expect(checkDecryptedValues('dev', 'POSTGRES_PASSWORD=qafiyah')).toEqual([]);
  });

  test('two secrets holding the same value are reported without the value', () => {
    const text = withLine(VALID_PROD, 'STATIC_API_KEY_FULL', HEX_A);
    expect(checkDecryptedValues('prod', text)).toContain(
      'STATIC_API_KEY_INTERNAL and STATIC_API_KEY_FULL hold the same value'
    );
  });

  test('half of a credential pair is reported', () => {
    const text = 'OAUTH_GITHUB_CLIENT_ID=github-id';
    expect(checkDecryptedValues('dev', text)).toContain(
      'OAUTH_GITHUB_CLIENT_ID and OAUTH_GITHUB_CLIENT_SECRET must be set together'
    );
  });

  test('half of the data bucket credential pair is reported', () => {
    const text = 'DATA_R2_ACCESS_KEY_ID=r2-data-access-key-id-13';
    expect(checkDecryptedValues('dev', text)).toContain(
      'DATA_R2_ACCESS_KEY_ID and DATA_R2_SECRET_ACCESS_KEY must be set together'
    );
  });

  test('the backup bucket cannot be the public assets bucket', () => {
    const text = withLine(VALID_PROD, 'ACCOUNTS_BACKUP_BUCKET', 'qafiyah-assets');
    expect(checkDecryptedValues('prod', text)).toContain(
      'ACCOUNTS_BACKUP_BUCKET must not be the public qafiyah-assets bucket'
    );
  });

  test('a DUMP_KEY__ key is unknown', () => {
    expect(checkDecryptedValues('dev', 'DUMP_KEY__0046_15_10_2026=p')).toContain(
      'DUMP_KEY__0046_15_10_2026 is not a known key (add it to scripts/secrets/schema.ts)'
    );
  });
});

describe('checkEncryptedNames', () => {
  test('sops metadata lines are ignored and encrypted values pass', () => {
    const text = 'POSTGRES_PASSWORD=ENC[AES256_GCM,data:x]\nsops_version=3.13.3';
    expect(checkEncryptedNames('dev', text)).toEqual([]);
  });

  test('a value committed in plaintext is reported', () => {
    const text = 'POSTGRES_PASSWORD=hunter2\nsops_version=3.13.3';
    expect(checkEncryptedNames('dev', text)).toContain(
      'POSTGRES_PASSWORD (line 1) is stored unencrypted'
    );
  });

  test('missing required keys are caught without decrypting', () => {
    expect(checkEncryptedNames('prod', 'sops_version=3.13.3')).toContain(
      'STATIC_API_KEY_INTERNAL is required in prod'
    );
  });
});

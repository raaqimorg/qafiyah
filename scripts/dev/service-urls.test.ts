import { describe, expect, test } from 'bun:test';

import { serviceUrls } from './service-urls';

describe('serviceUrls', () => {
  test('derives the two connection strings from the dev defaults and ports', () => {
    const urls = serviceUrls({});
    expect(urls.corpusDatabase).toBe(
      'postgresql://qafiyah_api:qafiyah-dev-pg-reader@localhost:5434/qafiyah'
    );
    expect(urls.accountsDatabase).toBe(
      'postgresql://qafiyah_accounts:qafiyah-dev-pg-accounts@localhost:5434/qafiyah_accounts'
    );
  });

  test('honors explicit passwords and the database name', () => {
    const urls = serviceUrls({
      PG_READER_PASSWORD: 'r',
      PG_ACCOUNTS_PASSWORD: 'a',
      POSTGRES_DB: 'db',
    });
    expect(urls.corpusDatabase).toBe('postgresql://qafiyah_api:r@localhost:5434/db');
    expect(urls.accountsDatabase).toBe(
      'postgresql://qafiyah_accounts:a@localhost:5434/qafiyah_accounts'
    );
  });
});

#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR

dump=""
for dump_dir in $(find /dumps -mindepth 1 -maxdepth 1 -type d | sort -r); do
  candidate="$(find "${dump_dir}" -maxdepth 1 -name '*.dump' -type f | head -1)"
  if [[ -n "${candidate}" ]]; then
    dump="${candidate}"
    break
  fi

  first_part="$(find "${dump_dir}" -maxdepth 1 -name '*.dump.part-*' ! -name '*.enc' -type f | sort | head -1)"
  if [[ -n "${first_part}" ]]; then
    dump="/tmp/$(basename "${first_part%.part-*}")"
    echo "[db-init] reassembling split dump from ${dump_dir}..."
    find "${dump_dir}" -maxdepth 1 -name '*.dump.part-*' ! -name '*.enc' -type f | sort | xargs cat >"${dump}"
    trap 'rm -f "${dump}"' EXIT
    break
  fi
done

if [[ -z "${dump}" ]]; then
  echo "[db-init] no usable dump found in /dumps, starting with an empty database" >&2
  exit 0
fi

dump_name="$(basename "${dump_dir}")"
dump_number="${dump_name%%_*}"

echo "[db-init] restoring ${dump} into ${POSTGRES_DB}..."
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -c 'DROP SCHEMA IF EXISTS public CASCADE;'
pg_restore --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  --format=custom --no-owner --no-acl "${dump}"

psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -c 'CREATE EXTENSION IF NOT EXISTS pg_stat_statements;'

echo "[db-init] checking that the dump has the table and column names of dump 0052 or newer..."
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'poems' AND column_name = 'variant_of_id'
  ) THEN
    RAISE EXCEPTION 'the dump is older than 0052 and has the old table and column names; restore it with the code of version 38 or older';
  END IF;
END $$;
SQL

echo "[db-init] applying refresh_related_poems()..."
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -f /docker-entrypoint-initdb.d/sql/refresh-related-poems.sql

echo "[db-init] applying fill_poem_slug()..."
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -f /docker-entrypoint-initdb.d/sql/poem-former-slugs.sql

echo "[db-init] applying fill_poet_slug()..."
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -f /docker-entrypoint-initdb.d/sql/poet-former-slugs.sql

echo "[db-init] applying the feelings tree rows..."
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -f /docker-entrypoint-initdb.d/sql/feelings.sql

echo "[db-init] applying merge_poem()..."
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -f /docker-entrypoint-initdb.d/sql/merge-poem.sql

echo "[db-init] applying merge_poet() and reattribute_poem()..."
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -f /docker-entrypoint-initdb.d/sql/merge-poet.sql

echo "[db-init] applying refresh_random_poem_pool() and pick_random_poem()..."
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -f /docker-entrypoint-initdb.d/sql/random-poem.sql

echo "[db-init] applying refresh_poem_diacritics()..."
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -f /docker-entrypoint-initdb.d/sql/poem-diacritics.sql

echo "[db-init] applying the word ending functions..."
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -f /docker-entrypoint-initdb.d/sql/word-endings.sql

echo "[db-init] refreshing the taxonomy stats tables from the restored data..."
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -f /docker-entrypoint-initdb.d/sql/refresh-taxonomy-stats.sql
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -c 'SELECT public.refresh_taxonomy_stats();'

echo "[db-init] filling random_poem_pool from the restored data..."
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
  -c 'SELECT public.refresh_random_poem_pool();'

if [[ -n "${PG_API_PASSWORD:-}" ]]; then
  echo "[db-init] provisioning read-only role qafiyah_api..."
  psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" <<'SQL'
\getenv api_pw PG_API_PASSWORD
SELECT 'CREATE ROLE qafiyah_api LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qafiyah_api')
\gexec
SET pg_stat_statements.track_utility = off;
SET log_statement = 'none';
SET log_min_error_statement = 'panic';
ALTER ROLE qafiyah_api WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'api_pw';
REVOKE ALL ON SCHEMA public FROM qafiyah_api;
GRANT USAGE ON SCHEMA public TO qafiyah_api;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO qafiyah_api;
SQL
  psql -v ON_ERROR_STOP=1 -v dbname="${POSTGRES_DB}" \
    --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" <<'SQL'
REVOKE CONNECT ON DATABASE :"dbname" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"dbname" TO qafiyah_api;
SQL
else
  echo "[db-init] PG_API_PASSWORD unset; skipping read-only role provisioning" >&2
fi

echo "[db-init] tagging database with dump ${dump_number}..."
psql -v ON_ERROR_STOP=1 -v dbname="${POSTGRES_DB}" -v dump_number="${dump_number}" \
  --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" <<'SQL'
COMMENT ON DATABASE :"dbname" IS :'dump_number';
SQL

echo "[db-init] restore complete"

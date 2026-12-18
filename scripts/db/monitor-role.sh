#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR

: "${PG_MONITOR_PASSWORD:?PG_MONITOR_PASSWORD is required}"
: "${PGDATABASE:?PGDATABASE is required}"

psql -v ON_ERROR_STOP=1 -v dbname="${PGDATABASE}" <<'SQL'
\getenv monitor_pw PG_MONITOR_PASSWORD
SELECT 'CREATE ROLE qafiyah_monitor LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qafiyah_monitor')
\gexec
SET pg_stat_statements.track_utility = off;
SET log_statement = 'none';
SET log_min_error_statement = 'panic';
ALTER ROLE qafiyah_monitor WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'monitor_pw';
GRANT pg_monitor TO qafiyah_monitor;
GRANT CONNECT ON DATABASE :"dbname" TO qafiyah_monitor;
GRANT USAGE ON SCHEMA public TO qafiyah_monitor;
SQL

echo "[monitor-role] qafiyah_monitor is ready"

#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR

folder="${1:-}"

admin_psql() {
  docker compose exec -T -e PSQL_DATABASE="${PSQL_DATABASE:-postgres}" db \
    sh -c 'exec psql -v ON_ERROR_STOP=1 -qtA --username "$POSTGRES_USER" --dbname "$PSQL_DATABASE" "$@"' psql "$@"
}

live="$(docker compose exec -T db printenv POSTGRES_DB | tr -d '[:space:]')"
next="${live}_next"
previous="${live}_previous"

db_bytes="$(admin_psql -c "SELECT pg_database_size('${live}')")"
disk="$(docker compose exec -T db df -Pk /var/lib/postgresql | awk 'NR == 2 { print $2, $4 }')"
read -r disk_kb free_kb <<<"${disk}"
needed_kb=$((db_bytes / 1024 + disk_kb / 10))
if ((free_kb < needed_kb)); then
  echo "✗ a restore beside ${live} needs $((needed_kb / 1048576)) GB free (its size, plus 10% of the disk), and the disk has $((free_kb / 1048576)) GB" >&2
  exit 1
fi

trap 'admin_psql -c "DROP DATABASE IF EXISTS ${next}" >/dev/null 2>&1 || true' EXIT
admin_psql -c "DROP DATABASE IF EXISTS ${previous}" -c "DROP DATABASE IF EXISTS ${next}" -c "CREATE DATABASE ${next}"

echo "→ restoring the newest dump into ${next}, while the API keeps serving ${live}"
docker compose exec -T -e POSTGRES_DB="${next}" db bash -s <scripts/db/init.sh
docker compose run --rm --no-deps -e PGDATABASE="${next}" db-monitor-role

poems="$(PSQL_DATABASE="${next}" admin_psql -c 'SELECT count(*) FROM poems')"
if [[ "${poems}" -eq 0 ]]; then
  echo "✗ ${next} has no poems after the restore, so ${live} stays as it is" >&2
  exit 1
fi

if [[ -z "${folder}" ]] || ! ./scripts/data/index-install.sh "${folder}" "${next}" --stage; then
  echo "✗ no prebuilt search index fits ${folder:-this dump}, so ${live} stays as it is: run bun run index:push ${folder:-<dump-folder>} from this commit first (production never reindexes)" >&2
  exit 1
fi
echo "→ staged the prebuilt search index of ${folder} beside the live index"

swap() {
  admin_psql >/dev/null <<SQL
ALTER DATABASE $1 WITH ALLOW_CONNECTIONS false;
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('$1', '$2') AND pid <> pg_backend_pid();
BEGIN;
ALTER DATABASE $1 RENAME TO $3;
ALTER DATABASE $2 RENAME TO $1;
COMMIT;
SQL
}

echo "→ swapping ${next} (${poems} poems) in for ${live}"
if ! swap "${live}" "${next}" "${previous}"; then
  admin_psql -c "ALTER DATABASE ${live} WITH ALLOW_CONNECTIONS true"
  echo "✗ the swap failed, and ${live} still serves the old dump and its index" >&2
  exit 1
fi

if ! ./scripts/data/index-install.sh "${folder}" "${live}" --activate; then
  echo "✗ the new search index did not activate, so ${live} goes back to the old dump" >&2
  if ! swap "${live}" "${previous}" "${next}"; then
    echo "✗ the swap back failed too: ${live} serves the new dump with the old index, and ${previous} holds the old dump" >&2
  fi
  admin_psql -c "ALTER DATABASE ${live} WITH ALLOW_CONNECTIONS true"
  exit 1
fi
admin_psql -c "DROP DATABASE ${previous}"
echo "✓ ${live} serves the new dump and its index"

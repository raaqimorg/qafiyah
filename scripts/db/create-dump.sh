#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR
cd "$(dirname "$0")/../.."

if [[ $# -ne 1 ]]; then
  echo "usage: $0 <prod-db-host>" >&2
  exit 1
fi

host="$1"
user="${POSTGRES_USER:-qafiyah}"
db="${POSTGRES_DB:-qafiyah}"

echo "[create-dump] refreshing poems.has_diacritics on ${host}..."
psql -v ON_ERROR_STOP=1 -h "${host}" -U "${user}" -d "${db}" \
  -c 'SELECT public.refresh_poem_diacritics();'

echo "[create-dump] refreshing related_poems on ${host}..."
psql -v ON_ERROR_STOP=1 -h "${host}" -U "${user}" -d "${db}" \
  -c 'SELECT public.refresh_related_poems();'

echo "[create-dump] refreshing the taxonomy stats tables on ${host}..."
psql -v ON_ERROR_STOP=1 -h "${host}" -U "${user}" -d "${db}" \
  -c 'SELECT public.refresh_taxonomy_stats();'

out="qafiyah_public_$(date +%Y%m%d_%H%M%S).dump"
echo "[create-dump] dumping ${db}@${host} to ${out}..."
pg_dump -h "${host}" -p 5432 -U "${user}" -d "${db}" \
  --schema=public --no-owner --no-privileges --no-tablespaces \
  -Fc -f "${out}"

echo "[create-dump] wrote ${out}"

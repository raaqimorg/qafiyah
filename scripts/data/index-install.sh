#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR
cd "$(dirname "$0")/../.."

if [[ $# -lt 2 || $# -gt 3 || ($# -eq 3 && ! "$3" =~ ^--(replace|stage|activate)$) ]]; then
  echo "usage: $0 <dump-folder> <database> [--replace|--stage|--activate], for example 0050_12_12_2026 qafiyah_next --stage" >&2
  exit 1
fi
dump="$1"
database="$2"
mode="${3:-}"

source ./scripts/data/r2.sh
data_check_name db "${dump}"

restored="$(docker compose exec -T -e PSQL_DATABASE="${database}" db sh -c \
  'psql -v ON_ERROR_STOP=1 -tA --username "$POSTGRES_USER" --dbname "$PSQL_DATABASE" -c "SELECT shobj_description(oid, '"'"'pg_database'"'"') FROM pg_database WHERE datname = current_database()"' |
  tr -d '[:space:]')"
if [[ "${restored}" != "${dump%%_*}" ]]; then
  echo "[index] ${database} holds dump ${restored:-none}, not ${dump}, so no prebuilt index fits it" >&2
  exit 1
fi

indexer() {
  docker compose run --rm --no-deps -T "$@"
}

listed="$(indexer search-indexer /usr/local/bin/qafiyah-search-indexer dirs)"
mapfile -t dirs < <(printf '%s' "${listed}")

activate() {
  # shellcheck disable=SC2016 # the container shell expands these, not this one
  indexer --entrypoint sh search-indexer -c '
set -eu
for name in "$@"; do
  test -f "/search-index/.incoming-$name/$name/meta.json"
done
for name in "$@"; do
  rm -rf "/search-index/.old-$name"
  if [ -d "/search-index/$name" ]; then
    mv "/search-index/$name" "/search-index/.old-$name"
  fi
  mv "/search-index/.incoming-$name/$name" "/search-index/$name"
  rm -rf "/search-index/.incoming-$name" "/search-index/.old-$name"
  for other in "/search-index/${name%%-*}"-*; do
    if [ "$other" != "/search-index/$name" ]; then
      rm -rf "$other"
    fi
  done
done
' sh "${dirs[@]}"
}

if [[ "${mode}" == --activate ]]; then
  activate
  echo "[index] activated the staged index of ${dump}" >&2
  exit 0
fi

# shellcheck disable=SC2016 # the container shell expands these, not this one
if [[ -z "${mode}" ]] &&
  indexer --entrypoint sh search-indexer -c 'test -f "/search-index/$1/meta.json" && test -f "/search-index/$2/meta.json"' sh "${dirs[@]}"; then
  echo "[index] the volume already holds ${dirs[*]}" >&2
  exit 0
fi

key="$(printf '%s\n' "${dirs[@]}" | sha256sum | cut -c1-12)"
folder="${dump}_${key}"
if ! ./scripts/data/pull.sh "index/${folder}"; then
  echo "[index] no prebuilt index/${folder} to download" >&2
  exit 1
fi

# shellcheck disable=SC2016 # the container shell expands these, not this one
indexer --volume "${PWD}/data/index/${folder}:/incoming:ro" --entrypoint sh search-indexer -c '
set -eu
for name in "$@"; do
  rm -rf "/search-index/.incoming-$name"
  mkdir "/search-index/.incoming-$name"
  tar -xf "/incoming/$name.tar" -C "/search-index/.incoming-$name"
  test -f "/search-index/.incoming-$name/$name/meta.json"
done
' sh "${dirs[@]}"
rm -rf "data/index/${folder}"

if [[ "${mode}" == --stage ]]; then
  echo "[index] staged index/${folder} beside the live index" >&2
  exit 0
fi
activate
echo "[index] installed index/${folder}" >&2

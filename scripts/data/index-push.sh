#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR
cd "$(dirname "$0")/../.."

if [[ $# -ne 1 ]]; then
  echo "usage: $0 <dump-folder>, for example 0050_12_12_2026 (the dump that the dev database holds)" >&2
  exit 1
fi
dump="$1"

if [[ -f .env ]]; then
  set -a
  # shellcheck source=/dev/null # .env is local and untracked
  source .env
  set +a
fi

source ./scripts/data/r2.sh
data_check_name db "${dump}"
data_r2_require

# shellcheck disable=SC2016 # the container shell expands these, not this one
restored="$(./scripts/dev/compose.sh exec -T db sh -c \
  'psql -v ON_ERROR_STOP=1 -tA --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -c "SELECT shobj_description(oid, '"'"'pg_database'"'"') FROM pg_database WHERE datname = current_database()"' |
  tr -d '[:space:]')"
if [[ "${restored}" != "${dump%%_*}" ]]; then
  echo "[index-push] the dev database holds dump ${restored:-none}, not ${dump}: run bun run db:reset --dump ${dump} first" >&2
  exit 1
fi

cargo build --release --locked -p qafiyah-search-indexer
indexer=target/release/qafiyah-search-indexer
listed="$("${indexer}" dirs)"
mapfile -t dirs < <(printf '%s' "${listed}")
key="$(printf '%s\n' "${dirs[@]}" | sha256sum | cut -c1-12)"
folder="${dump}_${key}"
out="data/index/${folder}"

build_root="$(mktemp -d "${TMPDIR:-/tmp}/qafiyah-index.XXXXXX")"
trap 'rm -rf "${build_root}"' EXIT
port="$(./scripts/dev/compose.sh port db 5432)"

echo "[index-push] building index/${folder} from the dev database..." >&2
DATABASE_URL="postgresql://qafiyah_api:${PG_API_PASSWORD:-qafiyah-dev-pg-reader}@${port}/qafiyah" \
  SEARCH_INDEXER_FORCE=true \
  SEARCH_INDEX_DIR="${build_root}" \
  SEARCH_DICTIONARY_DIR="${PWD}/crates/search/hunspell/ar" \
  "${indexer}"

rm -rf "${out}"
mkdir -p "${out}"
for dir in "${dirs[@]}"; do
  COPYFILE_DISABLE=1 tar -C "${build_root}" -cf "${out}/${dir}.tar" "${dir}"
done

./scripts/data/push.sh "${out}"

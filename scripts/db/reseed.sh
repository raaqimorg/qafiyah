#!/usr/bin/env bash
set -euo pipefail

source ./scripts/lib/remote.sh
source ./scripts/data/r2.sh

usage() {
  echo "usage: $0 [-y|--yes] <dump-folder>, for example 0047_25_10_2026" >&2
  exit 1
}

assume_yes=false
folder=""
for arg in "$@"; do
  case "${arg}" in
    -y | --yes) assume_yes=true ;;
    *)
      [[ -z "${folder}" ]] || usage
      folder="${arg}"
      ;;
  esac
done
[[ -n "${folder}" ]] || usage
data_check_name db "${folder}"

git fetch --quiet origin
target_sha="$(git rev-parse origin/main)"
require_images "${target_sha}"
verified="$(verify_images "${target_sha}" api search-indexer)"

echo "→ Pulling the api and search-indexer images of origin/main, then restoring ${folder} beside ${REMOTE_HOST}'s corpus database, reindexing search from it, and swapping it in (the API keeps serving; qafiyah_accounts is untouched)."
if [[ "$assume_yes" != true ]]; then
  read -r -p "  Continue? [y/N] " reply
  [[ "$reply" =~ ^[Yy]$ ]] || { echo "  aborted"; exit 1; }
fi

{
  printf 'folder=%q\n' "${folder}"
  printf 'target_sha=%q\n' "${target_sha}"
  echo 'verified_images=()'
  echo "${verified}"
  cat <<'REMOTE'
set -euo pipefail
cd "$REMOTE_DIR"
git fetch --depth 1 origin "$target_sha"
git reset --hard "$target_sha"
./scripts/secrets/pull.sh prod
./scripts/db/use-dump.sh "${folder}"
pull_verified_images "$target_sha" "${verified_images[@]}"
./scripts/db/restore-and-swap.sh "${folder}"
rollout api
tag_db_container "$(docker compose ps -q db)"
echo ""
echo "=== prod status ==="
docker compose ps
echo ""
echo "✓ restored ${folder} ($(git rev-parse --short HEAD))"
REMOTE
} | remote_exec ./scripts/lib/tag-db-container.sh ./scripts/lib/rollout.sh ./scripts/lib/pull-images.sh

check_public_health

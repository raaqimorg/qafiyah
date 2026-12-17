#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR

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
verified="$(verify_images "${target_sha}" api search-indexer web)"

echo "→ Pulling the api, search-indexer, and web images of origin/main, then restoring ${folder} beside ${REMOTE_HOST}'s corpus database, reindexing search from it, swapping it in, replacing api and web, and purging Cloudflare (the API keeps serving; qafiyah_accounts is untouched)."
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
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR
cd "$REMOTE_DIR"
git fetch --depth 1 origin "$target_sha"
git reset --hard "$target_sha"
./scripts/secrets/pull.sh prod
./scripts/db/use-dump.sh "${folder}"
pull_verified_images "$target_sha" "${verified_images[@]}"
./scripts/db/restore-and-swap.sh "${folder}"
rollout api
rollout web
tag_db_container "$(docker compose ps -q db)"
purge_cloudflare_cache
echo ""
echo "=== prod status ==="
docker compose ps
echo ""
echo "✓ restored ${folder} ($(git rev-parse --short HEAD))"
REMOTE
} | remote_exec ./scripts/lib/tag-db-container.sh ./scripts/lib/rollout.sh ./scripts/lib/pull-images.sh ./scripts/lib/purge-cloudflare.sh

check_public_health

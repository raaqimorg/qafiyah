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

echo "→ Pulling the api and search-indexer images of origin/main, then restoring ${folder} beside ${REMOTE_HOST}'s corpus database, rebuilding search from it, and swapping it in (the API keeps serving; qafiyah_accounts is untouched)."
if [[ "$assume_yes" != true ]]; then
  read -r -p "  Continue? [y/N] " reply
  [[ "$reply" =~ ^[Yy]$ ]] || { echo "  aborted"; exit 1; }
fi

{
  printf 'folder=%q\n' "${folder}"
  cat <<'REMOTE'
set -euo pipefail
cd "$REMOTE_DIR"
git fetch --depth 1 origin main
git reset --hard FETCH_HEAD
./scripts/secrets/pull.sh prod
./scripts/db/use-dump.sh "${folder}"
target_sha=$(git rev-parse HEAD)
printf '\n# Set by the deploy: the images and the Sentry release of this commit\nIMAGE_TAG=%s\nSENTRY_RELEASE=%s\n' "$target_sha" "${target_sha:0:7}" >>.env
docker compose pull api search-indexer
./scripts/db/restore-and-swap.sh "${folder}"
rollout api
tag_db_container "$(docker compose ps -q db)"
echo ""
echo "=== prod status ==="
docker compose ps
echo ""
echo "✓ restored ${folder} ($(git rev-parse --short HEAD))"
REMOTE
} | remote_exec ./scripts/lib/tag-db-container.sh ./scripts/lib/rollout.sh

check_public_health

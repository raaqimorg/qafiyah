#!/usr/bin/env bash
set -euo pipefail

source ./scripts/lib/remote.sh

echo "→ Rebuilding the search index on ${REMOTE_HOST} from the corpus database ..."

remote_exec <<'REMOTE'
set -euo pipefail
cd "$REMOTE_DIR"
docker compose run --rm -e SEARCH_INDEXER_FORCE=true search-indexer
REMOTE

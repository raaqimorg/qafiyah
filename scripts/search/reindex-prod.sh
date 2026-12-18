#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR

source ./scripts/lib/remote.sh

echo "→ Reindexing search on ${REMOTE_HOST} from the corpus database ..."

# shellcheck disable=SC2119 # the heredoc is the whole remote script, with no helper files
remote_exec <<'REMOTE'
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR
cd "$REMOTE_DIR"
docker compose run --rm -e SEARCH_INDEXER_FORCE=true search-indexer
REMOTE

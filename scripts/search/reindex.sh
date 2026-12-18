#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR

./scripts/dev/compose.sh run --rm --build --no-deps -e SEARCH_INDEXER_FORCE=true search-indexer "$@"

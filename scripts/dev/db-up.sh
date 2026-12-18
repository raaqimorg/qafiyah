#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR

cd "$(dirname "$0")/../.."

source ./scripts/lib/tag-db-container.sh

./scripts/dev/compose.sh up -d --wait db "$@"
container_id="$(./scripts/dev/compose.sh ps -q db "$@")"
tag_db_container "${container_id}"

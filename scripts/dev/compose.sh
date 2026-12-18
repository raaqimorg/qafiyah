#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR

cd "$(dirname "$0")/../.."

dev_default() {
  local name="$1" value="$2"
  [[ -n "${!name:-}" ]] && return 0
  [[ -f .env ]] && grep -qE "^[[:space:]]*(export[[:space:]]+)?${name}=" .env && return 0
  export "${name}=${value}"
}
dev_default POSTGRES_PASSWORD qafiyah
dev_default PG_API_PASSWORD qafiyah-dev-pg-reader
dev_default PG_ACCOUNTS_PASSWORD qafiyah-dev-pg-accounts
dev_default PG_MONITOR_PASSWORD qafiyah-dev-pg-monitor
dev_default GRAFANA_ADMIN_PASSWORD qafiyah-dev-grafana
dev_default IMAGE_TAG dev

uid="$(id -u)"
gid="$(id -g)"
dev_default DEV_UID "${uid}"
dev_default DEV_GID "${gid}"
mkdir -p .dev/search-index

export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-qafiyah-dev}"

files=(-f docker-compose.yml -f docker-compose.dev.yml)
[[ -n "${COMPOSE_CI_FILE:-}" ]] && files+=(-f "${COMPOSE_CI_FILE}")

exec docker compose "${files[@]}" "$@"

#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR
cd "$(dirname "$0")/../.."
source ./scripts/secrets/lib.sh

env_name="${1:-dev}"
source_file="$(secrets_file_for "${env_name}")"
require_sops
[[ -f "${source_file}" ]] || { echo "[secrets] ${source_file} does not exist" >&2; exit 1; }
if [[ "${env_name}" == dev ]]; then
  bun scripts/secrets/check.ts dev
fi

umask 077
tmp_env="$(mktemp .env.XXXXXX)"
trap 'rm -f "${tmp_env}"' EXIT
{
  echo "# Generated from ${source_file} by scripts/secrets/pull.sh. Edit with: bun run secrets:edit ${env_name}"
  sops_dotenv decrypt "${source_file}"
  if [[ "${env_name}" == prod ]]; then
    commit="$(git rev-parse HEAD)"
    echo "# The images and the Sentry release of the checked-out commit"
    echo "IMAGE_TAG=${commit}"
    echo "SENTRY_RELEASE=${commit:0:7}"
  fi
} >"${tmp_env}"
mv "${tmp_env}" .env
trap - EXIT

echo "[secrets] wrote .env from ${source_file}" >&2

#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR

cd "$(dirname "$0")/../.."
ROOT="$(pwd)"

pkill -f "${ROOT}/.*astro" || true
pkill -f "${ROOT}/target/debug/qafiyah-api" || true
pkill -f "${ROOT}/target/debug/qafiyah-mcp" || true

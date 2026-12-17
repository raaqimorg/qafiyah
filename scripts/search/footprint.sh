#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR

if [[ $# -eq 0 ]]; then
  echo "usage: bun run search:footprint <container>..." >&2
  exit 1
fi

for container in "$@"; do
  echo "== ${container}"
  docker stats --no-stream --format '{{.MemUsage}} cpu {{.CPUPerc}}' "${container}"
  docker exec "${container}" sh -c 'grep -E "^(anon|file|file_mapped) " /sys/fs/cgroup/memory.stat'
done

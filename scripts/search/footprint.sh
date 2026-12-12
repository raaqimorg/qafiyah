#!/usr/bin/env bash
set -euo pipefail

if [[ $# -eq 0 ]]; then
  echo "usage: bun run search:footprint <container>..." >&2
  exit 1
fi

for container in "$@"; do
  echo "== ${container}"
  docker stats --no-stream --format '{{.MemUsage}} cpu {{.CPUPerc}}' "${container}"
  docker exec "${container}" sh -c 'grep -E "^(anon|file|file_mapped) " /sys/fs/cgroup/memory.stat'
done

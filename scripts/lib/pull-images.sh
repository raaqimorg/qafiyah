#!/usr/bin/env bash

pull_verified_images() {
  local tag="$1" entry service digest
  shift
  for entry in "$@"; do
    service="${entry%%@*}"
    digest="${entry#*@}"
    docker pull --quiet "ghcr.io/raaqimorg/qafiyah-${service}@${digest}" >/dev/null
    docker tag "ghcr.io/raaqimorg/qafiyah-${service}@${digest}" "ghcr.io/raaqimorg/qafiyah-${service}:${tag}"
    echo "  ${service}  ${digest:0:19}"
  done
}

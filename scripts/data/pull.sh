#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR
cd "$(dirname "$0")/../.."

if [[ -f .env ]]; then
  set -a
  # shellcheck source=/dev/null # .env is local and untracked
  source .env
  set +a
fi

source ./scripts/data/r2.sh

if [[ $# -eq 0 ]]; then
  if ! data_r2_ready; then
    echo "[data-pull] no R2 token in .env, nothing to download" >&2
    exit 0
  fi
  newest="$(awk '$2 ~ /^db\// { print $2 }' "${DATA_PINS}" | LC_ALL=C sort | tail -1)"
  if [[ -z "${newest}" ]]; then
    echo "[data-pull] ${DATA_PINS} pins no db/ folder" >&2
    exit 1
  fi
  set -- "${newest}"
fi

if [[ $# -ne 1 || "$1" != */* ]]; then
  echo "usage: $0 [<category>/<folder>], for example db/0046_15_10_2026" >&2
  exit 1
fi

category="${1%%/*}"
folder="${1#*/}"
data_check_name "${category}" "${folder}"
data_r2_require

target="data/${category}/${folder}"
if [[ -f "${target}/SHA256SUMS" ]]; then
  echo "[data-pull] using ${category}/${folder}" >&2
  exit 0
fi

pinned="$(data_pinned_digest "${category}" "${folder}")"
if [[ -z "${pinned}" ]]; then
  echo "[data-pull] ${DATA_PINS} does not pin ${category}/${folder}" >&2
  exit 1
fi

if ! data_complete_in_bucket "${category}" "${folder}"; then
  echo "[data-pull] ${category}/${folder} is not complete in the bucket" >&2
  exit 1
fi

download="${target}/.download"
rm -rf "${download}"
mkdir -p "${download}"
trap 'rm -rf "${download}"' EXIT

echo "[data-pull] downloading ${category}/${folder}..." >&2
data_r2 "${PWD}/${target}" copy "r2:${DATA_BUCKET}/${category}/${folder}" /data/.download
downloaded="$(sha256sum "${download}/SHA256SUMS")"
if [[ "${downloaded%% *}" != "${pinned}" ]]; then
  echo "[data-pull] the SHA256SUMS of ${category}/${folder} does not match ${DATA_PINS}" >&2
  exit 1
fi
if ! (cd "${download}" && sha256sum -c --quiet SHA256SUMS >&2); then
  echo "[data-pull] checksum mismatch in ${category}/${folder}" >&2
  exit 1
fi

listed="$(awk '{ name = $2; sub(/^\*/, "", name); print name }' "${download}/SHA256SUMS")"
shopt -s dotglob nullglob
for entry in "${download}"/*; do
  name="${entry##*/}"
  if [[ "${name}" != SHA256SUMS ]] && ! grep -qxF -- "${name}" <<<"${listed}"; then
    echo "[data-pull] ${category}/${folder} holds ${name}, which SHA256SUMS does not list" >&2
    exit 1
  fi
done
shopt -u dotglob nullglob

while IFS= read -r name; do
  mv -f "${download}/${name}" "${target}/${name}"
done <<<"${listed}"
mv -f "${download}/SHA256SUMS" "${target}/SHA256SUMS"
echo "[data-pull] using ${category}/${folder}" >&2

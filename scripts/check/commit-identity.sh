#!/usr/bin/env bash
set -Eeuo pipefail
shopt -s inherit_errexit
trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR

allowed="$(git config --local --get qafiyah.allowedEmail || true)"
[[ -n "${allowed}" ]] || exit 0

refuse() {
  echo "[commit-identity] $1" >&2
  echo "[commit-identity] only the address in this clone's qafiyah.allowedEmail may author, commit, or co-author here" >&2
  exit 1
}

email_of() {
  sed -E 's/^.*<([^>]*)>.*$/\1/'
}

check_staged() {
  local author committer
  author="$(git var GIT_AUTHOR_IDENT | email_of)"
  committer="$(git var GIT_COMMITTER_IDENT | email_of)"
  [[ "${author}" == "${allowed}" ]] || refuse "the author email is not the allowed one"
  [[ "${committer}" == "${allowed}" ]] || refuse "the committer email is not the allowed one"
}

check_commit() {
  local sha="$1" author committer message trailers trailer email
  local -a trailer_lines
  author="$(git log -1 --format=%ae "${sha}")"
  committer="$(git log -1 --format=%ce "${sha}")"
  [[ "${author}" == "${allowed}" ]] || refuse "commit ${sha:0:12} has a different author email"
  [[ "${committer}" == "${allowed}" ]] || refuse "commit ${sha:0:12} has a different committer email"
  message="$(git log -1 --format=%B "${sha}")"
  trailers="$(grep -E '^[A-Za-z-]+-[Bb]y:.*<[^>]*@[^>]*>' <<<"${message}" || true)"
  mapfile -t trailer_lines < <(printf '%s' "${trailers}")
  for trailer in "${trailer_lines[@]}"; do
    email="$(email_of <<<"${trailer}")"
    [[ "${email}" == "${allowed}" ]] || refuse "commit ${sha:0:12} has a trailer with a different email"
  done
}

check_push() {
  local zero local_sha remote_sha sha listed
  local -a range shas
  zero="$(git hash-object --stdin </dev/null | tr '0-9a-f' '0')"
  while read -r _ local_sha _ remote_sha; do
    [[ "${local_sha}" == "${zero}" ]] && continue
    if [[ "${remote_sha}" == "${zero}" ]]; then
      range=("${local_sha}" --not --remotes)
    else
      range=("${remote_sha}..${local_sha}" --not --remotes)
    fi
    listed="$(git rev-list "${range[@]}")"
    mapfile -t shas < <(printf '%s' "${listed}")
    for sha in "${shas[@]}"; do
      check_commit "${sha}"
    done
  done
}

case "${1:-}" in
  pre-commit) check_staged ;;
  pre-push) check_push ;;
  *)
    echo "usage: $0 pre-commit|pre-push" >&2
    exit 2
    ;;
esac

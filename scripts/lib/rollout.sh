#!/usr/bin/env bash

rollout() {
  svc="$1"
  old=$(docker compose ps -q "$svc")
  n_old=$(printf '%s\n' "$old" | grep -c . || true)
  if ((n_old < 1)); then
    echo "→ starting $svc (nothing of it was running)"
    docker compose up -d --no-deps --wait "$svc"
    return
  fi
  config=$(docker compose config "$svc")
  n_new=$(sed -n "/^  $svc:/,/^  [^ ]/s/^    scale: //p" <<<"$config")
  n_new="${n_new:-1}"
  target=$((n_old + n_new))
  echo "→ rolling $svc ($n_old -> $target -> $n_new)"
  docker compose up -d --no-deps --no-recreate --scale "$svc=$target" "$svc"
  deadline=$((SECONDS + 150))
  while :; do
    ids=$(docker compose ps -q "$svc"); n=0; h=0
    for id in $ids; do
      n=$((n + 1))
      s=$(docker inspect -f '{{.State.Health.Status}}' "$id" 2>/dev/null || echo none)
      [[ "$s" == healthy ]] && h=$((h + 1))
    done
    ((n >= target && h == n)) && break
    ((SECONDS >= deadline)) && { echo "✗ rollout $svc timeout ($h/$n healthy)"; docker compose logs --tail=40 "$svc"; exit 1; }
    sleep 2
  done
  echo "  $svc: new replica(s) healthy → draining the old one by one"
  for id in $old; do
    sleep 7
    docker stop "$id" >/dev/null
    docker rm "$id" >/dev/null
  done
}

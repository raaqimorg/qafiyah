#!/bin/sh
set -u
for name in STATIC_API_KEY_INTERNAL OAUTH_STATE_SECRET; do
  value="$(printenv "$name" || true)"
  if [ -z "$value" ]; then
    echo "[web] $name is empty, refusing to start" >&2
    exit 1
  fi
done

build_assets=/app/apps/web/dist/client/_astro
earlier_assets=/var/lib/web-assets/_astro
if [ -w "$earlier_assets" ]; then
  (cd "$build_assets" && find . -type f) | while read -r file; do
    if [ -e "$earlier_assets/$file" ]; then
      touch "$earlier_assets/$file"
    else
      mkdir -p "$earlier_assets/${file%/*}" && cp "$build_assets/$file" "$earlier_assets/$file"
    fi
  done
  find "$earlier_assets" -type f -mtime +7 -delete
else
  echo "[web] $earlier_assets is not writable, so pages from earlier builds will miss their scripts" >&2
fi

HOST="${HOST:-127.0.0.1}" PORT="${SSR_PORT:-4321}" bun /app/apps/web/dist/server/entry.mjs &
server_pid=$!
until nc -z 127.0.0.1 "${SSR_PORT:-4321}"; do
  if ! kill -0 "$server_pid" 2>/dev/null; then
    echo "[web] the Astro server exited before it listened" >&2
    exit 1
  fi
  sleep 0.1
done
nginx -g 'daemon off;' &
nginx_pid=$!

# shellcheck disable=SC2329 # the TERM and INT trap below calls term
term() {
  kill -QUIT "$nginx_pid" 2>/dev/null
  wait "$nginx_pid" 2>/dev/null
  kill -TERM "$server_pid" 2>/dev/null
  wait "$server_pid" 2>/dev/null
  exit 0
}
trap term TERM INT

while kill -0 "$server_pid" 2>/dev/null && kill -0 "$nginx_pid" 2>/dev/null; do
  sleep 5
done

kill "$server_pid" "$nginx_pid" 2>/dev/null
exit 1

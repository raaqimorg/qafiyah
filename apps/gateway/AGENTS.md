# Gateway Agent Guide

This directory is configuration only, with no code and no build. The production gateway is the stock `nginxinc/nginx-unprivileged` image, pinned by tag in `docker-compose.yml`. It listens on `127.0.0.1:80`, and proxies every request to the website's nginx.

- What it does in the traffic path, and its environment variables: `docs/deployment/services.md` ("Gateway").
- How the zero-downtime rollout depends on it: `docs/deployment/architecture.md`.

`default.conf.template` is the one configuration file. `docker-compose.yml` mounts it into `/etc/nginx/templates/`, and the image renders it into `/etc/nginx/conf.d/default.conf` at start, with `BACKEND` and `SET_REAL_IP_FROM` filled in. Its settings:

1. It proxies the backend through an nginx variable: `set $backend ${BACKEND}; proxy_pass $backend;`. So nginx asks the Docker resolver (`127.0.0.11 valid=5s`) again at request time. With a literal `proxy_pass`, nginx keeps the IP of the `web` service from startup. Then it answers 502 after a zero-downtime web rollout gives the replacement a new IP.
2. `proxy_read_timeout` is 60s. The app has no streaming, WebSocket, or SSE upstream. A longer limit would keep a gateway connection busy on any server-side render that hangs.
3. `proxy_next_upstream error timeout; proxy_next_upstream_tries 2;` tries a request again once, when the connection to the `web` service fails or times out. nginx never tries again a request that is not idempotent, such as a POST, after it was sent.
4. `proxy_connect_timeout` is 2s. A connect on the Docker network takes less than a millisecond. During a web rollout, nginx can still pick the removed replica's IP for up to 5 seconds (the resolver's `valid=5s`), and nothing answers there (#323). The website's nginx uses the same 2s for its connection to the API.
5. `proxy_set_header X-Request-ID $request_id;` gives every request a new id, and `traceparent` and `tracestate` are set to empty. So a client cannot choose the request id, or join requests into one trace. The website's nginx logs the id, and the API keeps it (`apps/observability/AGENTS.md`, "Traces and request ids").
6. `real_ip_header CF-Connecting-IP` with `set_real_ip_from ${SET_REAL_IP_FROM}` gives nginx the visitor address. It appends that address to `X-Forwarded-For`, which the website's nginx trusts from the gateway network only.
7. `access_log off`. The website's nginx logs every request, with the same request id.
8. `keepalive_timeout` is 100s. cloudflared keeps an idle connection for 90s (its default `keepAliveTimeout`), so the gateway must keep it longer. With the image's 65s, cloudflared could send a request on a connection that nginx had just closed.

A deploy applies a changed template without stopping traffic: it renders the template again in the running container, checks it with `nginx -t`, and reloads nginx. A template that fails the check is rolled back (#338).

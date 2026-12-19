# WorkSphere deployment

## Rehearse locally

From the repository root with Node 24, npm and Docker Compose v2 or later, run the following commands with loopback ports 8080 and 8443 free.

```sh
npm ci
npm run test:deploy
```

The script builds the production images and launches a uniquely named Compose project. The check overlay adds a disposable MongoDB replica set and Redis on the internal network. It uses random keys, an unused SMTP address and a private Caddy CA trusted only by the test client. It checks TLS, fallback routing, headers, gzip, private API responses, file permissions, an authenticated WebSocket and dashboard totals. It stops Redis, expects readiness to fail while liveness succeeds, restarts Redis and checks recovery. Normal teardown removes this project's volumes and temporary environment file. Never use the check overlay for real data.

The load sample alternates 100 dashboard reads and 100 readiness probes over HTTPS with ten concurrent clients. It uses one owner, one project and 500 open tasks. The one-second mixed p95 limit catches gross regressions on the local runner. Benchmark representative tenant counts, concurrent writes, uploads, network distances and sustained traffic separately before setting a service objective.

## Prepare a production host

1. Use a dedicated Docker host. Point a DNS name at the host and allow inbound TCP 80 and 443 to Caddy. This configuration expects Caddy to face clients directly. The API has no published port. Keep the Compose network private.
2. Provision an authenticated MongoDB replica set with transactions, change streams and index creation. Provision a separate authenticated Redis with persistence and no eviction. Use encrypted connections and private network access. Ensure names resolve from the API container. Loopback inside that container refers to the API itself.
3. Copy `.env.production.example` to `.env.production` outside version control and restrict file access to the deployment account. Use an exact HTTPS origin without a path or trailing slash. Set the connection URIs, SMTP relay, credentials and verified sender. Quote literal values containing dollar signs with single quotes. Generate two independent signing secrets with the command below, running it twice in a private terminal. Persist both across restarts. Do not print expanded Compose configuration to CI logs.
4. Configure malware scanning for attachments before public exposure. Use a single API replica while throttles and attachments are local. Live payments are unsupported. Leave Stripe unset unless intentionally using test mode.
5. Take coordinated backups of MongoDB and the uploads volume with writes paused. Back up the secret configuration and Caddy data separately. Test restoration to an isolated host before accepting traffic.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

## Release and verify

Use a stable Compose project name and set RELEASE to a unique image tag per release in the deployment shell. The commands below use a POSIX shell on the host. Replace the example domain.

```sh
export RELEASE=$(git rev-parse --short=12 HEAD)
docker compose -p worksphere --env-file .env.production config --quiet
docker compose -p worksphere --env-file .env.production up -d --build --wait --wait-timeout 180
curl -fsS https://app.example.org/api/v1/health
curl -fsS https://app.example.org/api/v1/ready
curl -fsSI https://app.example.org/login
```

Use a clean release checkout. Caddy obtains the public certificate on the host. Verify the certificate and redirects externally. Check sign-up and actual email delivery, login and refresh, a private task attachment, live updates between two accounts, a denied cross-workspace read and a direct reload of a nested route. Inspect the administrator health view and job backlog. Confirm anonymous API failures are JSON. Do not point the disposable load test at a production URL.

Monitor readiness, HTTP failures and latency, disk headroom, database availability, expired certificates, job retries, change feed warnings and failed email delivery. Docker health status alone does not remove the API from rotation. A single host can experience downtime during updates. Investigate repeated 503s with `docker compose -p worksphere --env-file .env.production logs --tail 100 api`. Redact sensitive data before sharing logs.

## Roll back

Retain the previous pair of tagged images, Compose configuration and compatible secrets. Pause writes and check data compatibility before rollback. Use the previous configuration with the same project name and volumes.

```sh
export RELEASE=previous-tag
docker compose -p worksphere --env-file .env.production up -d --no-build --wait --wait-timeout 180
```

Repeat the external checks. If schemas or files are incompatible, restore a matched backup into an isolated environment and reconcile intervening writes before switching traffic. Never remove production volumes during an update or rollback.

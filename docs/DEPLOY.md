# Deploying to kuular.site/hackathon-oct-3

> **Server config moved.** The compose service and nginx route are versioned in the website repo's `infra/` (see `infra/README.md` here). This file keeps the history of the manual setup and the app-side deploy, which is unchanged.

The app runs on the kuular.site VPS as its own container behind the site's existing nginx. The personal site stays static and is untouched, apart from one nginx location block. GitLab CI deploys on every push to `main`.

```
browser → nginx (kuular.site)
            ├─ /                   → personal site (static, its own CI)
            └─ /hackathon-oct-3/   → gridready container (node server/index.mjs)
                                      serves dist/ and POST /api/assist
```

## One-time setup on the VPS

1. **Deploy folder,** owned by the same deploy user the site's CI uses:
   ```bash
   sudo mkdir -p /srv/gridready/app && sudo chown deploy:deploy /srv/gridready/app
   ```
2. **Optional AI rewrite key.** Skip it for a rules-only assistant.
   ```bash
   sudo install -m 600 /dev/null /srv/gridready/gridready.env
   # then add: ANTHROPIC_API_KEY=...   (optional: ASSIST_MODEL=...)
   ```
   The VPS is in Moscow, and the Anthropic API does not serve Russia, so calls from this server will likely be refused. The app then falls back to the rule-based assistant automatically.
3. **Container:** add the `gridready` service from `infra/docker-compose.gridready.yml` to `/srv/kuular.site/docker-compose.yml`, then run `docker compose up -d gridready`.
4. **nginx:** paste `infra/nginx.gridready.conf` into the HTTPS (`listen 443`) `server` block of `/srv/kuular.site/nginx/conf.d/kuular.site.conf`. Don't edit the main `nginx.conf`. Then run `docker compose exec nginx nginx -t` and `docker compose exec nginx nginx -s reload`. Use the nginx service name from that compose file if it differs. Until the first deploy, the path returns 502. That's expected, and the rest of the site is unaffected.

## One-time setup in GitLab (this project)

1. **Settings → CI/CD → Variables.** Add each as **Protected** and **Masked** (or hidden). The values are the same as the kuular.site project except `DEPLOY_PATH`.
   | Key | Type | Value |
   |---|---|---|
   | `SSH_PRIVATE_KEY` | File | the deploy key used by kuular.site |
   | `SSH_KNOWN_HOSTS` | File | same as kuular.site |
   | `SSH_USER` | Variable | same as kuular.site |
   | `SSH_HOST` | Variable | same as kuular.site |
   | `DEPLOY_PATH` | Variable | `/srv/gridready/app` |
2. **Settings → Repository → Protected branches:** make sure `main` is protected, so only it receives the variables.
3. **Settings → CI/CD → General pipelines:** untick **Public pipelines**, so job logs are visible only to members. The project is public.

## AI briefing key

`/api/briefing` uses `ANTHROPIC_API_KEY` from `/srv/gridready/gridready.env`, model `claude-opus-5-5` (override with `BRIEFING_MODEL`). Without a key, or if the API is unreachable from the Moscow VPS, it returns the rule-based briefing. To route through a proxy in a supported region, set `ANTHROPIC_BASE_URL` (e.g. `https://my-relay.example.com`) in the same env file; the server appends `/v1/messages`.

## Releasing

The orchestrator merges `dev` into `main` and pushes. CI then runs typecheck, tests and build (with `BASE_PATH=/hackathon-oct-3/`), and rsyncs `dist/`, `server/` and `src/assistant/validation.mjs` to `/srv/gridready/app`. `node --watch` picks up server changes, and the app files are served from disk, so no container restart is needed.

## Local check of the production build

```bash
BASE_PATH=/hackathon-oct-3/ npm run build
BASE_PATH=/hackathon-oct-3/ PORT=8080 npm start   # open http://localhost:8080/hackathon-oct-3/
```

# Server infrastructure lives in the website repo

nginx, Docker Compose (including the `gridready` service) and the `/hackathon-oct-3/` route are versioned in the website repo (`gitlab.com/godnjybot/website`, folder `infra/`), because nginx belongs to the website. Changing them there and pushing deploys them.

This repo only deploys the app itself: its CI rsyncs `dist/`, `server/` and `src/assistant/validation.mjs` to `/srv/gridready/app`, where the `gridready` container (`node --watch`) serves it.

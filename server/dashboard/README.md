# dashboard

The resident's dashboard for NOVA (Vite, React 18, TypeScript, TanStack Query; wiki: [Stack > Web app](https://sweg9.github.io/docs/overview/stack)). It talks only to the server API (`server/api/`), typed from its spec.

## Run

```bash
npm install          # also generates src/api/schema.d.ts and public/mockServiceWorker.js
npm run dev          # http://localhost:5173, answered by the browser mock (MSW)
npm run dev:real     # the same app against a real server; /api is proxied to VITE_API_TARGET
npm test             # Vitest, with the same mock
npm run build
```

- **Mock.** `src/mocks/` answers every route of the spec in the browser with demo data, so the app runs with no server. Nothing leaves the page. A reload starts the data again. It plays a bedtime scenario over the live WebSocket in the hub's order and shapes (backend-server 0.6.0), and acts like the hub for the emergency stop, Try again, Leave it, the move order and the yes-or-no answer to a situation. Demo password: `nova-demo` (mock only).
- **API notes.** What was adopted in 0.5.0 and 0.6.0 and what is still proposed: [docs/proposed-api.md](docs/proposed-api.md). The live event types and the home map (`HomeLayout`) are in `src/api/proposed.ts`, taken from the spec.
- **Real server.** `VITE_API_TARGET` defaults to `http://127.0.0.1:8000`: the server and the hub run on this computer as the [hub README](../../hub/README.md#run) says (`--demo-scenarios` plays the demo scenarios). The proxy strips `/api`, like the ingress. For a cluster, include its `/api`: `VITE_API_TARGET=https://sweg9.localhost:8443/api`. Put a different target in `.env.local`, which is never committed (C-10).
- **API types.** `api/backend-server.yaml` is a copy of `server/api/openapi/backend-server.yaml`, the team's contract. `npm run api:sync` copies it again from there and regenerates the types.

## Screens

| Screen | State | Requirements |
|---|---|---|
| Sign-in, sign-out | Built (`/me`, `/login`, `/logout`) | C-10 |
| Safety bar: emergency stop and pause, on every screen | Built. Pause reads its state from `GET /proactive` | FR-10, FR-06, C-04, C-06 |
| Home: situation, robot, runs, map with the robot and its route | Built (`situation`, `robot`, `visits`, `run.progress`) | FR-05, FR-09 |
| Situation → run: plan, yes or no when the hub asks, wireless result per device, visit order, press progress | Built | FR-05, FR-06, FR-07, FR-09 |
| Failures: Try again, Leave it | Built (`resolution` of each run) | C-09, C-08 |
| Mappings: by room and on the map; confirm or reject | Built. Change device and new check wait on API routes; the map waits on `GET /map` | FR-02, C-08 |
| Send the robot: ordered stops on the map | Built (`POST /robot/route`, `robot.route`) | C-04, C-08 |
| History & stats | Built from `GET /runs` | FR-12, C-07 |
| Routines: keep, change the time, remove, and how independently each acts | Built (`POST /routines/{id}/feedback`) | FR-04, FR-06, C-06, C-03 |

- No live camera view: video never leaves the home (C-05).

## Deploy: the Dashboard image

In the architecture of 2026-11-25 the Dashboard is a pod in k3s beside FastAPI. The ingress sends `/` to it, `/api` to FastAPI (prefix stripped) and the `grafana.` subdomain to Grafana, so the Dashboard and the API share one origin and the session cookie stays `SameSite=Strict`.

```bash
docker build -t live-demo:local .
docker run --rm -p 8080:8080 live-demo:local     # http://localhost:8080, /healthz for probes
```

- **Image** (`Dockerfile`, `deploy/nginx.conf`): the built app on `nginx-unprivileged`, port **8080**, non-root (uid 101). It runs with a read-only root filesystem and a `/tmp` emptyDir, and with no capabilities. Static files only: no secrets, no mock (its worker is left out of `dist/`), no textured scan (C-05, C-10). `.dockerignore` keeps `local/` and `.env*` out of the build context.
- **Headers on every answer:** a CSP that allows only this origin (`'wasm-unsafe-eval'` for the 3D model decoder), HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, and a `Permissions-Policy` that turns off the camera and the microphone. `/api/*` that reaches this pod answers 404, never the app.
- **Image** `ghcr.io/sweg9/live-demo` was built and pushed by the CI of the [live-demo](https://github.com/sweg9/live-demo) repository.
- **For `server/deploy/k8s/server/web.yaml`**: `containerPort: 8080`; `securityContext` with `runAsNonRoot: true`, `readOnlyRootFilesystem: true`, `allowPrivilegeEscalation: false`, `capabilities: {drop: [ALL]}`; an `emptyDir` at `/tmp`; probes on `/healthz`; a NetworkPolicy with no egress for the `web` pod (the browser reaches `/api` through the ingress, never this pod). Then add `web.yaml` to `kustomization.yaml` and uncomment the `/` route in `ingress.yaml`.

## Map: 2D plan and 3D model

The map switches between 2D and 3D. Both draw the same data (`src/map/model.ts`), so marks, links and the robot sit on the same spots.

- **Plan.** Rooms, straight walls (gaps are doors) and furniture boxes in `src/mocks/layout.ts`, measured from the map team's LiDAR scan of 2026-11-24 and straightened by hand. Switch and device positions are estimates until the map team marks them.
- **3D sources.** `Model` (default) builds clean walls, floors and furniture from the plan. `Scan` shows the raw LiDAR shape, `public/scan/home-shape.glb` (no texture). `Photo` shows the textured scan, which stays in `local/` on the owner's computer: it is git-ignored, served only by the dev server and never built into `dist/` (C-05).
- **Rebuilding from a new scan** (OBJ + MTL + JPG):

  ```bash
  node tools/scan-to-glb.mjs <scan.obj>       # public/scan/home-shape.glb and local/scan/home-textured.glb
  uv run --with numpy --with scipy --with matplotlib python -I tools/scan_to_plan.py <scan.obj> plan.json --debug plan.png
  ```

  `scan_to_plan.py` gives a draft of walls and furniture; check it against `plan.png` and correct it by hand before it goes into the layout. The scan itself never goes into this repository.


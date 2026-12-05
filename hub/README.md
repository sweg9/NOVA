# hub

The hub runs on a laptop at home (`uv run nova hub`). It keeps every record in SQLite, runs each routine from trigger to check, and is the only part that touches the camera and the hand. It never imports `server` or `ai_engine`: it asks the enclave through the server, with sealed photos.

## Layout

```text
hub/
├── main.py              # starts the hub: database, scheduler, link to the server
├── link.py              # the WebSocket to the server: token, reconnect, heartbeat, stop first
├── app.py               # answers each API route the server relays (sign-in, sessions, records)
├── orchestrator.py      # one run: plan, wireless channels in order, visit order, gate, press, check
├── safety.py            # Safety Guard: risk check and the gate before every move and press (FR-10)
├── answers.py           # asks the enclave: decide, people in view, before-and-after check
├── camera.py, seal.py   # Reader: one photo per step, sealed with a KMS data key (C-05)
├── press.py, verifier.py # press through the RAL, then the camera check (FR-08, FR-11)
├── channels/            # Wi-Fi, IR and Bluetooth adapters and their tests (FR-03, FR-07)
├── ral/                 # Robot Abstraction Layer: linear_actuators (serial), unity_sim, script
├── registry.py          # controls, devices and their links (FR-02)
├── routines.py, triggers.py, prefs.py   # habits, schedules, sensor events (FR-04, FR-05)
├── scan.py, watch.py    # scanning a room and watching the resident use a control
├── learning.py, runs.py, export.py      # channel scores, link confidence, the run log (FR-12)
├── explain.py, views.py # plain-language explanations and the views the Dashboard reads
├── scenario.py, seed.py, demo_home.json, home_map.json   # the demo home and its scenarios
├── backup.py            # daily backup of the records
├── dashboard.py         # read-only Streamlit screen (`nova dashboard`), works offline
├── db/                  # SQLAlchemy models and session
└── migrations/          # Alembic: change a table only through a new migration
```

## Status of the Python code (hub, server, enclave)

A skeleton of the 2026-11-20 split ([Modules](https://sweg9.github.io/docs/overview/modules)). Built and tested:

- **common:** the shared names (`vocab.py`), every hub message of contract version 2 (`messages.py`), the run entry with rules L-04, L-05 and L-09 (`runlog.py`), the settings files, JSON logs (`logs.py`).
- **hub:** the database tables and their migrations, the daily backup, the channel adapter and RAL interfaces with the `stub` and `script` implementations, the link to the server (`link.py`: token, reconnect, heartbeat, stop first), every route of the spec answered from the database with sign-in and sessions (`app.py`), the explanation templates (`explain.py`), `nova seed-demo` (`seed.py`, `demo_home.json`), the orchestrator (`orchestrator.py`: plan, every wireless channel in order within its time limit, visit order, the Safety Guard's risk check, `refind` and the gate before each press, one more look after unsure, retry or leave kept in `run_choices`, move orders, arrival confirmation, emergency stop), the learning updates (`learning.py`), the run log (`runs.py`, `nova export-runs`), the scan and the watch (`scan.py`, `watch.py`, `POST /scans`), habits and triggers (`routines.py`, `triggers.py`, `POST /sensors/{sensor}/events`), the WIFI, IR and BT adapters with channel tests (`channels/`), the simulator RAL (`ral/unity_sim.py`), the read-only Streamlit screen (`dashboard.py`, `nova dashboard`), situations, and the demo scenarios as a trigger source (`scenario.py`, `--demo-scenarios`).
- **server:** every API route of the spec, relayed to the hub (`503` while the hub is offline), the login limit, the emergency stop that waits for `stop.done`, and the hub's WebSocket, which hands the hub's requests to the enclave over the enclave link (`server/api/enclave_link.py`: vsock, or TCP for development) without holding up the hub's other messages, and puts their sealed photos in S3 as they are (`server/api/store.py`, `s3_bucket`).
- **enclave:** the enclave program (`nova enclave`, `server/enclave/main.py`): `init` with the settings and the temporary AWS credentials, then one answer per request from the handlers on `ai_engine`, and the autonomy policy (`decide`, FR-06). Tested over TCP with `FakeEngine` (`tests/contract/test_enclave_link.py`); not run in a Nitro Enclave yet.
- **sealing (C-05):** the hub seals a photo (`hub/seal.py`) and the enclave opens it (`server/enclave/unseal.py`), in the shared format of `common/sealing.py`. See [Sealed photos](../server/README.md#sealed-photos).
- **hub answers:** the Reader (`hub/camera.py`) takes and seals one photo per step, and `hub/answers.py` asks the enclave for the decision, the safety gate (`people`) and the camera check; no answer or no photo goes on the safe side (only suggest, no press, unsure). Tested from the orchestrator to the enclave's handlers with a fake KMS and `FakeEngine` (`tests/contract/test_hub_to_enclave.py`). `refind` re-finds the control at its saved box before every press (FR-09). A demo scenario (`--demo-scenarios`) still gives fixed answers instead; it is the demo's way when the Nitro Enclave is not up, since outside it no photo opens.

The Dockerfile and the Kubernetes manifests in `server/deploy/` have not been run yet.

## Run

Run these from the repository root.

```bash
uv sync --extra server --extra hub        # Python 3.11
uv run pytest                              # tests, including the import rules
uv run ruff check . && uv run ruff format --check .
uv run nova hash-password               # prints the value for APP_PASSWORD_HASH
```

The server and the hub on one machine, with the demo home (for the Dashboard's development):

```bash
export HUB_TOKEN=dev APP_PASSWORD_HASH='<from hash-password>'
uv run nova seed-demo                   # once; delete data/hub/app.db to start over
uv run nova server --port 8000
uv run nova hub --stdout --demo-scenarios --server-url ws://127.0.0.1:8000/ws/hub
```

**The demo in one command.** `scripts/demo.sh up` starts a fresh demo home, the server, the hub with the demo scenarios and the Dashboard (`server/dashboard`, `npm run dev:real`); Ctrl-C stops all of them. In another terminal, `scripts/demo.sh play 1` plays scenario 1 and `scripts/demo.sh play 3` the short scenario 3, each judged as below. The first `up` asks for an app password and keeps only its hash in `data/demo.env`. Logs go to `data/demo/`. `--keep-db` keeps the records, `--no-web` leaves out the Dashboard.

**The hub on Windows** (the demo laptop may be one). Install [uv](https://docs.astral.sh/uv/) and Node.js, then in PowerShell:

```powershell
uv sync --extra server --extra hub
.\scripts\demo.ps1 up          # -KeepDb, -NoWeb as above; if scripts are blocked:
                               # powershell -ExecutionPolicy Bypass -File .\scripts\demo.ps1 up
.\scripts\demo.ps1 play 1      # in a second window; then play 3
```

It does what `demo.sh` does and shares `data\demo.env` with it. On Windows, `camera_api: auto` opens the camera through DirectShow, which also takes the exposure lock (FR-08). OpenCV's default there (Media Foundation) opens slowly and takes no exposure values. For the Arduino, set `serial_port` (the port the Arduino IDE shows, `COM6` on the demo laptop) in `settings/hub.yaml`. `demo.ps1` has not run on Windows yet; on the first try, look at `data\demo\*.err.log` if something stops.

With `--demo-scenarios`, `POST /scenarios/new_control/start` (demo scenario 1) or `one_press` (demo scenario 3 as shown: TV and heater off over Wi-Fi, one light pressed once, about 15 s) plays fixed answers through the real orchestrator; `leave_home` is scenario 3 with every failure path, for the Dashboard and tests; watch it on `/ws/app`. Without the flag those routes answer 404.

**Scenario judge.** With the pair running, `nova judge` plays scenario 1 and the short scenario 3 (`--scenario all` adds `leave_home`) through the API as the Dashboard would, plays the resident's part (approves questions, retries the unsure run once), and prints pass or fail with the numbers for the slides: trigger to first press, press to the check's answer, the check success rate (`common/judge.py`). It also checks the safety rules in every run: a gate pass right before each press (C-04), at most 2 presses (FR-11), no press after unsure (FR-08), wireless first (C-09).

```bash
JUDGE_PASSWORD=... uv run nova judge --url http://127.0.0.1:8000 --speed 20     # quick check
JUDGE_PASSWORD=... uv run nova judge --speed 1 --rounds 5 --json judge.json      # numbers for the slides
```

Exit code 0 when everything passed, 1 when a check failed. Only `--speed 1` numbers count; on the demo rig they include the real hand.

The session cookie is `Secure` and `SameSite=Strict`, so the Dashboard calls the server through its dev server's proxy (for Vite: `server.proxy` sends `/api` to `http://127.0.0.1:8000` and strips `/api`, like the ingress). Browsers accept `Secure` cookies on `http://localhost`.

The same pair runs on a shared dev instance on AWS, kept stopped when unused: [`server/deploy/dev-ec2/`](../server/deploy/dev-ec2/README.md).

On AWS: set up the EC2 instance as `server/deploy/README.md` says, then `kubectl apply -k server/deploy/k8s` there. The hub runs on the laptop at home:

```bash
HUB_TOKEN=... APP_PASSWORD_HASH=... uv run nova hub
```

The API and the hub's WebSocket are at `https://<domain>/api`, and Grafana at `https://grafana.<domain>`; the domain is still open.

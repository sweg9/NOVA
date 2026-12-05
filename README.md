# NOVA: Non-connected Object Vision and Actuation for Proactive Smart Homes

NOVA lets a proactive smart-home agent operate controls that are not on the network: wall switches, toggles and power strips. A camera finds each control and works out which device it runs, routines try wireless channels first, and when they fail a robot presses the control after a safety check, and the camera confirms the result.

This repository gathers the whole system in one place, arranged by where each part runs: the actuator, the hub at home, the server on AWS, and offline training.

> 26-2 Hanyang University Software Engineering Project, with LG Electronics

[Tech Blog](https://bit.ly/4B9N9jB) · [Development Wiki](https://sweg9.github.io/docs/) · [Paper (PDF)](https://sweg9.github.io/docs/papers/NOVA_documentation.pdf) · [Slides](https://sweg9.github.io/docs/slides/NOVA_presentation.pdf) · [Demo video](https://www.youtube.com/watch?v=PupATN_QnxI)

![NOVA system architecture](https://raw.githubusercontent.com/sweg9/.github/main/profile/architecture.png)

## Project Structure

```text
NOVA/
├── actuator/                    # Hand: what presses the control
│   ├── firmware/                # Arduino Nano sketches: linear actuator through a BTS7960 driver
│   └── simulator/               # Unity and web simulator of the robot (stands in for the hand)
├── hub/                         # Home: the laptop that keeps the records and runs every run
│   ├── orchestrator.py          # FR-07, FR-09, FR-11: wireless first, visit order, press, check
│   ├── safety.py                # FR-10: Safety Guard, the gate before every move and press
│   ├── camera.py, seal.py       # Reader: one photo per step, sealed before it leaves the home (C-05)
│   ├── channels/                # FR-07: Wi-Fi, IR and Bluetooth adapters
│   ├── ral/                     # Robot Abstraction Layer: linear actuators, simulator, script
│   ├── routines.py, triggers.py # FR-04, FR-05: habits, schedules and sensor triggers
│   ├── learning.py, runs.py     # FR-12: channel scores, link confidence, the run log
│   ├── db/, migrations/         # SQLite records (SQLAlchemy, Alembic)
│   └── dashboard.py             # read-only Streamlit screen that works offline
├── server/                      # AWS: one EC2 instance on k3s
│   ├── api/                     # FastAPI relay: Dashboard <-> hub, hub <-> enclave, sealed photos to S3
│   │   └── openapi/             # the API contract shared with the Dashboard
│   ├── enclave/                 # Nitro Enclave program: unseal, ai_engine, autonomy policy (FR-06)
│   ├── dashboard/               # the resident's Dashboard (Vite, React, TypeScript)
│   └── deploy/                  # k3s manifests, the enclave image, AWS test and dev instance
├── common/                      # shared by hub, server and enclave: messages, sealing format, settings, CLI
├── training/                    # Offline: the ai_engine package and how its models are made
│   ├── ai_engine/               # the Engine the enclave calls: detect, link, check, plan
│   ├── detector/, state/        # FR-01: YOLO11n control detector, switch state classifier
│   ├── linker/                  # FR-02: which device a control runs
│   ├── effect_check/            # FR-08: did the press work (before and after)
│   ├── lights/                  # ceiling-light detector for the demo room
│   ├── synthetic/               # Blender renders for training data
│   └── reports/                 # model cards and scores
├── settings/                    # every starting value: hub.yaml, server.yaml, enclave.yaml, risk.yaml (C-12)
├── standards/                   # team rules every part follows (C-, A-, L- rules, data model)
├── scripts/                     # demo.sh, demo.ps1: the whole demo on one laptop
└── tests/                       # pytest, each test marked with the requirement it serves
```

## How one run works

1. **Trigger** (hub): a schedule, a sensor or the resident starts a routine.
2. **Decide** (enclave): the autonomy policy answers act, ask or suggest, by the device's risk.
3. **Wireless first** (hub): each device is tried over Wi-Fi, IR or Bluetooth.
4. **Visit and press** (hub, actuator): for what wireless could not do, the robot goes to the control. The enclave finds people in a sealed photo, the Safety Guard passes the gate, and the hand presses.
5. **Check** (enclave): the camera compares before and after; an unsure answer never leads to another press.
6. **Learn** (hub): channel scores, link confidence and the run log are updated, and every step reaches the Dashboard live.

Photos leave the home only sealed (AES-256-GCM with a KMS data key), and only the attested Nitro Enclave can open them. No video leaves the home.

## Functional Requirements

| ID | Requirement | Where |
|---|---|---|
| FR-01 | Control recognition | `training/detector`, `server/enclave` |
| FR-02 | Device mapping | `training/linker`, `hub/registry.py` |
| FR-03 | Control-method registration | `hub/channels` |
| FR-04 | Routine registration and feedback | `hub/routines.py` |
| FR-05 | Trigger and intent | `hub/triggers.py` |
| FR-06 | Autonomy by risk | `server/enclave/policy.py` |
| FR-07 | Channel selection and wireless command | `hub/orchestrator.py`, `hub/channels` |
| FR-08 | State verification | `training/effect_check`, `hub/verifier.py` |
| FR-09 | Robot motion planning | `training/ai_engine/planner.py`, `hub/orchestrator.py` |
| FR-10 | Safety gate | `hub/safety.py` |
| FR-11 | Physical execution and result check | `hub/ral`, `actuator/firmware` |
| FR-12 | Learning and log | `hub/learning.py`, `hub/runs.py` |

Full requirements: [wiki](https://sweg9.github.io/docs/product/requirements).

## Quick Start

```bash
# 1. Python 3.11 and uv: the hub, the server and the enclave program
uv sync --extra server --extra hub
uv run pytest

# 2. The demo on one laptop: a fresh demo home, the server, the hub and the Dashboard
(cd server/dashboard && npm install)
scripts/demo.sh up          # Windows: .\scripts\demo.ps1 up

# 3. In another terminal: play scenario 1 (a new control) and judge it
scripts/demo.sh play 1
```

Each part has its own README: [hub](hub/README.md), [server](server/README.md), [actuator firmware](actuator/firmware/README.md), [simulator](actuator/simulator/README.md), [Dashboard](server/dashboard/README.md), [deploy](server/deploy/README.md), [training](training/README.md).

## Technologies

| Area | Choice |
|---|---|
| Hub and server | Python 3.11, uv, FastAPI, SQLite with SQLAlchemy and Alembic, APScheduler, Streamlit |
| Models | Ultralytics YOLO11n, MobileNetV3-small, Linker (probability table), PyTorch |
| Security | AWS Nitro Enclaves, AWS KMS, AES-256-GCM, Amazon S3 |
| Infrastructure | AWS EC2, k3s, Traefik, Grafana and Loki |
| Dashboard | Vite, React 18, TypeScript, TanStack Query |
| Hardware | Logitech StreamCam, Arduino Nano, BTS7960 driver, linear actuator |
| Simulator | Unity 6, three.js, Blender |

## Where this came from

The code was developed in separate repositories, which keep the full history. This repository is a snapshot of their `main` branches as of 2026-12-05.

| Here | Developed in |
|---|---|
| `common/`, `hub/`, `server/api/`, `server/enclave/`, `server/deploy/`, `actuator/firmware/` | [backend-server](https://github.com/sweg9/backend-server) |
| `training/` | [ai-engine](https://github.com/sweg9/ai-engine) (`yolo11n-640-synth` merged with `main`) |
| `server/dashboard/` | [live-demo](https://github.com/sweg9/live-demo) |
| `actuator/simulator/` | [sim-demo](https://github.com/sweg9/sim-demo) |
| `standards/` | [harness](https://github.com/sweg9/harness) |

The photo dataset stays in the private [dataset](https://github.com/sweg9/dataset) repository, and the trained weights on ai-engine's `models-lfs` branch.

## Team

| Name | Role | Built |
|---|---|---|
| Geonhak Lee | Backend Developer | The server on AWS, the Nitro Enclave and photo sealing, the Mapping Registry, the Routine Engine, the database, the API and the run log, deployment |
| Jemin An | Backend Developer | The hub's run path: the Control Orchestrator, channel adapters, the Robot Abstraction Layer and the Arduino firmware, the autonomy policy, the Safety Guard, learning updates |
| Jiwon Han | Frontend Developer | The resident's Dashboard: emergency stop and pause, live runs, mapping confirmation on a map, routine feedback, history |
| Hyunseo Choi | AI Developer | The models: YOLO11n control detector, Linker, before-and-after check, people detector, motion planner; the photo dataset and training |

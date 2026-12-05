# NOVA: Non-connected Object Vision and Actuation for Proactive Smart Homes

NOVA는 능동형 스마트홈 에이전트가 네트워크에 연결되지 않은 조작부, 즉 벽 스위치, 토글 스위치, 멀티탭을 다룰 수 있게 합니다. 카메라가 각 조작부를 찾아 어떤 기기를 켜고 끄는지 알아내고, 루틴은 먼저 무선 채널을 시도합니다. 무선이 실패하면 안전 확인을 거친 뒤 로봇이 조작부를 누르고, 카메라가 결과를 확인합니다.

이 저장소는 시스템 전체를 한곳에 모아, 각 부분이 실행되는 위치에 따라 정리합니다: actuator, 집에 있는 hub, AWS의 server, 오프라인 학습입니다.

> 26-2 한양대학교 소프트웨어공학 프로젝트, LG전자 협력

[Tech Blog](https://bit.ly/4B9N9jB) · [개발 위키](https://sweg9.github.io/NOVA_document/) · [논문 (PDF)](https://sweg9.github.io/NOVA_document/papers/NOVA_documentation.pdf) · [발표 자료](https://sweg9.github.io/NOVA_document/slides/NOVA_presentation.pdf) · [데모 영상](https://www.youtube.com/watch?v=PupATN_QnxI)

![NOVA 시스템 아키텍처](https://raw.githubusercontent.com/sweg9/.github/main/profile/architecture.png)

## 프로젝트 구조

```text
NOVA/
├── actuator/                    # 손: 조작부를 누르는 부분
│   ├── firmware/                # Arduino Nano 스케치: BTS7960 드라이버로 리니어 액추에이터 구동
│   └── simulator/               # 로봇의 Unity 및 웹 시뮬레이터 (손을 대신함)
├── hub/                         # 집: 기록을 보관하고 모든 실행을 수행하는 노트북
│   ├── orchestrator.py          # FR-07, FR-09, FR-11: 무선 우선, 방문 순서, 누르기, 확인
│   ├── safety.py                # FR-10: Safety Guard, 모든 이동과 누르기 전의 게이트
│   ├── camera.py, seal.py       # Reader: 단계마다 사진 한 장, 집을 떠나기 전에 봉인 (C-05)
│   ├── channels/                # FR-07: Wi-Fi, IR, Bluetooth 어댑터
│   ├── ral/                     # Robot Abstraction Layer: 리니어 액추에이터, 시뮬레이터, 스크립트
│   ├── routines.py, triggers.py # FR-04, FR-05: 습관, 일정, 센서 트리거
│   ├── learning.py, runs.py     # FR-12: 채널 점수, 연결 신뢰도, 실행 로그
│   ├── db/, migrations/         # SQLite 기록 (SQLAlchemy, Alembic)
│   └── dashboard.py             # 오프라인에서도 동작하는 읽기 전용 Streamlit 화면
├── server/                      # AWS: k3s 위의 EC2 인스턴스 하나
│   ├── api/                     # FastAPI 중계: 대시보드 <-> hub, hub <-> enclave, 봉인된 사진은 S3로
│   │   └── openapi/             # 대시보드와 공유하는 API 계약
│   ├── enclave/                 # Nitro Enclave 프로그램: 봉인 해제, ai_engine, 자율성 정책 (FR-06)
│   ├── dashboard/               # 거주자용 대시보드 (Vite, React, TypeScript)
│   └── deploy/                  # k3s 매니페스트, enclave 이미지, AWS 테스트 및 개발 인스턴스
├── common/                      # hub, server, enclave가 공유: 메시지, 봉인 형식, 설정, CLI
├── training/                    # 오프라인: ai_engine 패키지와 그 모델을 만드는 방법
│   ├── ai_engine/               # enclave가 호출하는 Engine: 탐지, 연결, 확인, 계획
│   ├── detector/, state/        # FR-01: YOLO11n 조작부 탐지기, 스위치 상태 분류기
│   ├── linker/                  # FR-02: 조작부가 어떤 기기를 켜고 끄는지
│   ├── effect_check/            # FR-08: 누르기가 효과가 있었는지 (전후 비교)
│   ├── lights/                  # 데모 방의 천장등 탐지기
│   ├── synthetic/               # 학습 데이터용 Blender 렌더
│   └── reports/                 # 모델 카드와 점수
├── settings/                    # 모든 초기값: hub.yaml, server.yaml, enclave.yaml, risk.yaml (C-12)
├── standards/                   # 모든 부분이 따르는 팀 규칙 (C-, A-, L- 규칙, 데이터 모델)
├── scripts/                     # demo.sh, demo.ps1: 노트북 한 대에서 전체 데모 실행
└── tests/                       # pytest, 각 테스트에 해당 요구사항 표시
```

## 한 번의 실행 흐름

1. **트리거** (hub): 일정, 센서 또는 거주자가 루틴을 시작합니다.
2. **결정** (enclave): 자율성 정책이 기기의 위험도에 따라 실행, 질문, 제안 중 하나로 답합니다.
3. **무선 우선** (hub): 각 기기를 Wi-Fi, IR 또는 Bluetooth로 시도합니다.
4. **방문과 누르기** (hub, actuator): 무선으로 처리하지 못한 것은 로봇이 조작부로 갑니다. enclave가 봉인된 사진에서 사람을 찾고, Safety Guard가 게이트를 통과시키면 손이 누릅니다.
5. **확인** (enclave): 카메라가 전후를 비교합니다. 확신이 없는 답은 절대 다시 누르기로 이어지지 않습니다.
6. **학습** (hub): 채널 점수, 연결 신뢰도, 실행 로그가 갱신되고, 모든 단계가 실시간으로 대시보드에 전달됩니다.

사진은 봉인된 상태(KMS 데이터 키를 사용한 AES-256-GCM)로만 집을 떠나며, 증명(attestation)된 Nitro Enclave만 열 수 있습니다. 영상은 집 밖으로 나가지 않습니다.

## 기능 요구사항

| ID | 요구사항 | 위치 |
|---|---|---|
| FR-01 | 조작부 인식 | `training/detector`, `server/enclave` |
| FR-02 | 기기 매핑 | `training/linker`, `hub/registry.py` |
| FR-03 | 제어 방식 등록 | `hub/channels` |
| FR-04 | 루틴 등록과 피드백 | `hub/routines.py` |
| FR-05 | 트리거와 의도 | `hub/triggers.py` |
| FR-06 | 위험도별 자율성 | `server/enclave/policy.py` |
| FR-07 | 채널 선택과 무선 명령 | `hub/orchestrator.py`, `hub/channels` |
| FR-08 | 상태 검증 | `training/effect_check`, `hub/verifier.py` |
| FR-09 | 로봇 동작 계획 | `training/ai_engine/planner.py`, `hub/orchestrator.py` |
| FR-10 | 안전 게이트 | `hub/safety.py` |
| FR-11 | 물리적 실행과 결과 확인 | `hub/ral`, `actuator/firmware` |
| FR-12 | 학습과 로그 | `hub/learning.py`, `hub/runs.py` |

전체 요구사항: [위키](https://sweg9.github.io/NOVA_document/product/requirements).

## 빠른 시작

```bash
# 1. Python 3.11과 uv: hub, server, enclave 프로그램
uv sync --extra server --extra hub
uv run pytest

# 2. 노트북 한 대에서 데모: 새 데모 집, server, hub, 대시보드
(cd server/dashboard && npm install)
scripts/demo.sh up          # Windows: .\scripts\demo.ps1 up

# 3. 다른 터미널에서: 시나리오 1(새 조작부)을 재생하고 판정
scripts/demo.sh play 1
```

각 부분에는 자체 README가 있습니다: [hub](hub/README.md), [server](server/README.md), [actuator 펌웨어](actuator/firmware/README.md), [시뮬레이터](actuator/simulator/README.md), [대시보드](server/dashboard/README.md), [배포](server/deploy/README.md), [학습](training/README.md).

## 기술 스택

| 영역 | 선택 |
|---|---|
| Hub와 server | Python 3.11, uv, FastAPI, SQLite (SQLAlchemy, Alembic), APScheduler, Streamlit |
| 모델 | Ultralytics YOLO11n, MobileNetV3-small, Linker (확률표), PyTorch |
| 보안 | AWS Nitro Enclaves, AWS KMS, AES-256-GCM, Amazon S3 |
| 인프라 | AWS EC2, k3s, Traefik, Grafana, Loki |
| 대시보드 | Vite, React 18, TypeScript, TanStack Query |
| 하드웨어 | Logitech StreamCam, Arduino Nano, BTS7960 드라이버, 리니어 액추에이터 |
| 시뮬레이터 | Unity 6, three.js, Blender |

## 코드의 출처

코드는 별도의 저장소들에서 개발되었으며, 전체 이력은 그 저장소들에 남아 있습니다. 이 저장소는 2026-12-05 기준 각 저장소 `main` 브랜치의 스냅샷입니다.

| 이 저장소 | 개발된 곳 |
|---|---|
| `common/`, `hub/`, `server/api/`, `server/enclave/`, `server/deploy/`, `actuator/firmware/` | [NOVA_backend](https://github.com/sweg9/NOVA_backend) |
| `training/` | [NOVA_AI](https://github.com/sweg9/NOVA_AI) (`yolo11n-640-synth`를 `main`에 병합) |
| `server/dashboard/` | [NOVA_frontend](https://github.com/sweg9/NOVA_frontend) (`dashboard/`) |
| `actuator/simulator/` | [NOVA_frontend](https://github.com/sweg9/NOVA_frontend) (`simulator/`) |
| `standards/` | [NOVA_document](https://github.com/sweg9/NOVA_document) 위키의 `wiki/standards/` (2026-12-05까지는 harness 레포) |

원래 저장소 이름은 2026-12-05까지 각각 backend-server, ai-engine, live-demo, sim-demo였습니다.

사진 데이터셋은 비공개 [dataset](https://github.com/sweg9/dataset) 저장소에, 학습된 가중치는 NOVA_AI의 `models-lfs` 브랜치에 있습니다.

## 팀

| 이름 | 역할 | 담당 |
|---|---|---|
| Geonhak Lee | 백엔드 개발 | AWS의 server, Nitro Enclave와 사진 봉인, Mapping Registry, Routine Engine, 데이터베이스, API와 실행 로그, 배포 |
| Jemin An | 백엔드 개발 | hub의 실행 경로: Control Orchestrator, 채널 어댑터, Robot Abstraction Layer와 Arduino 펌웨어, 자율성 정책, Safety Guard, 학습 갱신 |
| Jiwon Han | 프론트엔드 개발 | 거주자용 대시보드: 비상 정지와 일시 정지, 실시간 실행, 지도에서의 매핑 확인, 루틴 피드백, 이력 |
| Hyunseo Choi | AI 개발 | 모델: YOLO11n 조작부 탐지기, Linker, 전후 확인, 사람 탐지기, 동작 계획기; 사진 데이터셋과 학습 |

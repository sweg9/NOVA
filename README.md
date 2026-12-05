# NOVA Unified Workspace

연결되지 않은 스위치를 찾아 누르고 확인하는 스마트홈 프로젝트 NOVA의 모듈을 하나의 코드베이스로 모았습니다.
코드는 실행되는 위치에 따라 나뉩니다. `actuator/`에는 스위치를 누르는 펌웨어와 시뮬레이터가, `hub/`에는 집 노트북에서 도는 허브가, `server/`에는 AWS의 API · Nitro Enclave · 대시보드가, `training/`에는 오프라인 모델 학습 코드가 들어 있습니다.

프로젝트 소개는 [노션](https://bit.ly/4B9N9jB)과 [개발 위키](https://sweg9.github.io/NOVA_document/)에 있습니다.

## 디렉터리 레이아웃

```text
NOVA/
├── actuator/
│   ├── firmware/       # Arduino Nano 스케치: BTS7960 드라이버로 리니어 액추에이터 구동
│   └── simulator/      # Unity · 웹 시뮬레이터: 실제 하드웨어 대신 hub의 명령을 받음
├── hub/                # 집 노트북: 기록(SQLite), 실행 흐름, Safety Guard, 채널, RAL, 사진 봉인
├── server/
│   ├── api/            # FastAPI 중계 서버 (k3s), API 명세(openapi/)
│   ├── enclave/        # Nitro Enclave 프로그램: 사진 봉인 해제, ai_engine 호출, 자율성 정책
│   ├── dashboard/      # 거주자용 대시보드 (Vite · React · TypeScript)
│   └── deploy/         # k3s 매니페스트, enclave 이미지, AWS 테스트 · 개발 인스턴스
├── common/             # hub · server · enclave 공용: 메시지, 봉인 형식, 설정, CLI(`nova`)
├── training/           # ai_engine 패키지와 모델 학습: 탐지기, Linker, 효과 확인, 합성 데이터
├── settings/           # 모든 초기값: hub.yaml, server.yaml, enclave.yaml, risk.yaml
├── standards/          # 팀 표준 (규칙 C-01~C-13, 데이터 모델, 실행 로그, AI 출력)
├── scripts/            # demo.sh · demo.ps1: 노트북 한 대에서 전체 데모 실행
└── tests/              # pytest: common, hub, server, enclave, contract
```

각 폴더의 README와 스크립트는 원래 레포의 내용을 유지했습니다. 아래 요약을 참고해 필요한 모듈을 골라 실행하세요.

## actuator/

**actuator/firmware**
- [README](actuator/firmware/README.md)에 배선, 시리얼 명령(`PRESS`, `RELEASE`, `STOP`, `RESET`), 보드 설정이 정리되어 있습니다.
- `uv run nova hand ping`, `uv run nova hand press A1`처럼 hub 없이 보드를 직접 시험할 수 있습니다.

**actuator/simulator**
- 웹 데모는 브라우저로 `actuator/simulator/web/index.html`을 열면 됩니다.
- `settings/hub.yaml`에서 `hand: unity_sim`으로 두면 hub가 시뮬레이터를 실제 손 대신 움직입니다.

## hub/

- `uv run nova hub`로 실행합니다. 웹캠과 Arduino가 연결된 집 노트북에서 돕니다.
- `orchestrator.py`가 한 번의 실행(무선 우선 → 방문 → Safety Guard → 누르기 → 확인)을 담당하고, `channels/`에 Wi-Fi · IR · Bluetooth 어댑터, `ral/`에 손 구현이 있습니다.
- 자세한 내용: [hub/README.md](hub/README.md)

## server/

- **api**: `uv run nova server --port 8000`. 대시보드 요청을 hub로, hub 요청을 enclave로 넘기고 봉인된 사진을 S3에 둡니다. 데이터베이스는 없습니다.
- **enclave**: `uv run nova enclave`. 개발 중에는 `--tcp 127.0.0.1:5000`으로 일반 프로세스처럼 띄울 수 있습니다.
- **dashboard**: `cd server/dashboard && npm install && npm run dev`. 서버 없이 브라우저 목으로 돕니다.
- **deploy**: AWS 설정 순서는 [server/deploy/README.md](server/deploy/README.md)에 있습니다.
- 자세한 내용: [server/README.md](server/README.md)

## training/

- `ai_engine/`은 enclave가 불러 쓰는 패키지입니다(`pip install ./training`).
- 탐지기 · Linker · 효과 확인 학습 스크립트와 모델 카드(`reports/`)가 함께 있습니다. 학습된 가중치는 git에 넣지 않습니다.
- 자세한 내용: [training/README.md](training/README.md)

## 통합 개발 플로우

```bash
# 1. 파이썬 환경 (Python 3.11, uv): hub · server · enclave
uv sync --extra server --extra hub
uv run pytest

# 2. 노트북 한 대에서 데모: 새 데모 집, server, hub, 대시보드
(cd server/dashboard && npm install)
scripts/demo.sh up          # Windows: .\scripts\demo.ps1 up

# 3. 다른 터미널에서 시나리오 1을 재생하고 판정
scripts/demo.sh play 1
```

모든 초기값은 `settings/`에 있고, 비밀 값(`HUB_TOKEN`, `APP_PASSWORD_HASH` 등)은 환경 변수로만 넣습니다.

## 원래 레포

이 워크스페이스는 2026-12-05 기준 각 레포 `main`의 스냅샷입니다. 개발 이력은 원래 레포에 있습니다.

| 폴더 | 원래 레포 |
|---|---|
| `common/`, `hub/`, `server/api/`, `server/enclave/`, `server/deploy/`, `actuator/firmware/` | [NOVA_backend](https://github.com/sweg9/NOVA_backend) |
| `training/` | [NOVA_AI](https://github.com/sweg9/NOVA_AI) |
| `server/dashboard/`, `actuator/simulator/` | [NOVA_frontend](https://github.com/sweg9/NOVA_frontend) |
| `standards/` | [NOVA_document](https://github.com/sweg9/NOVA_document) (`wiki/standards/`) |

사진 데이터셋은 비공개 [dataset](https://github.com/sweg9/dataset) 레포에 있습니다.

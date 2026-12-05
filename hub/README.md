# hub

hub는 집에 있는 노트북에서 실행됩니다(`uv run nova hub`). 모든 기록을 SQLite에 보관하고, 각 루틴을 트리거부터 확인까지 실행하며, 카메라와 손을 다루는 유일한 부분입니다. `server`나 `ai_engine`을 import하지 않습니다: 봉인된 사진과 함께 server를 거쳐 enclave에 요청합니다.

## 구성

```text
hub/
├── main.py              # hub 시작: 데이터베이스, 스케줄러, server와의 연결
├── link.py              # server와의 WebSocket: 토큰, 재연결, heartbeat, 정지 우선
├── app.py               # server가 중계하는 각 API 경로에 응답 (로그인, 세션, 기록)
├── orchestrator.py      # 한 번의 실행: 계획, 순서대로 무선 채널, 방문 순서, 게이트, 누르기, 확인
├── safety.py            # Safety Guard: 위험도 확인과 모든 이동·누르기 전의 게이트 (FR-10)
├── answers.py           # enclave에 질의: 결정, 화면 속 사람, 전후 확인
├── camera.py, seal.py   # Reader: 단계마다 사진 한 장, KMS 데이터 키로 봉인 (C-05)
├── press.py, verifier.py # RAL로 누르고 카메라로 확인 (FR-08, FR-11)
├── channels/            # Wi-Fi, IR, Bluetooth 어댑터와 그 테스트 (FR-03, FR-07)
├── ral/                 # Robot Abstraction Layer: linear_actuators (시리얼), unity_sim, script
├── registry.py          # 조작부, 기기, 그 연결 (FR-02)
├── routines.py, triggers.py, prefs.py   # 습관, 일정, 센서 이벤트 (FR-04, FR-05)
├── scan.py, watch.py    # 방 스캔과 거주자의 조작부 사용 관찰
├── learning.py, runs.py, export.py      # 채널 점수, 연결 신뢰도, 실행 로그 (FR-12)
├── explain.py, views.py # 쉬운 말 설명과 대시보드가 읽는 뷰
├── scenario.py, seed.py, demo_home.json, home_map.json   # 데모 집과 그 시나리오
├── backup.py            # 기록의 일일 백업
├── dashboard.py         # 읽기 전용 Streamlit 화면 (`nova dashboard`), 오프라인에서도 동작
├── db/                  # SQLAlchemy 모델과 세션
└── migrations/          # Alembic: 테이블은 새 migration으로만 변경
```

## Python 코드 현황 (hub, server, enclave)

2026-11-20 분할([Modules](https://sweg9.github.io/NOVA_document/overview/modules))의 골격입니다. 구현 및 테스트된 부분:

- **common:** 공유 이름(`vocab.py`), 계약 버전 2의 모든 hub 메시지(`messages.py`), 규칙 L-04, L-05, L-09를 따르는 실행 항목(`runlog.py`), 설정 파일, JSON 로그(`logs.py`).
- **hub:** 데이터베이스 테이블과 migration, 일일 백업, `stub`과 `script` 구현을 포함한 채널 어댑터 및 RAL 인터페이스, server와의 연결(`link.py`: 토큰, 재연결, heartbeat, 정지 우선), 로그인과 세션을 포함해 데이터베이스로 응답하는 명세의 모든 경로(`app.py`), 설명 템플릿(`explain.py`), `nova seed-demo`(`seed.py`, `demo_home.json`), orchestrator(`orchestrator.py`: 계획, 각 시간 제한 안에서 순서대로 모든 무선 채널, 방문 순서, Safety Guard의 위험도 확인, 각 누르기 전의 `refind`와 게이트, 확신이 없을 때 한 번 더 보기, `run_choices`에 보관되는 재시도 또는 두기, 이동 명령, 도착 확인, 비상 정지), 학습 갱신(`learning.py`), 실행 로그(`runs.py`, `nova export-runs`), 스캔과 관찰(`scan.py`, `watch.py`, `POST /scans`), 습관과 트리거(`routines.py`, `triggers.py`, `POST /sensors/{sensor}/events`), 채널 테스트를 포함한 WIFI, IR, BT 어댑터(`channels/`), 시뮬레이터 RAL(`ral/unity_sim.py`), 읽기 전용 Streamlit 화면(`dashboard.py`, `nova dashboard`), 상황(situation), 트리거 소스로서의 데모 시나리오(`scenario.py`, `--demo-scenarios`).
- **server:** hub로 중계되는 명세의 모든 API 경로(hub가 오프라인이면 `503`), 로그인 제한, `stop.done`을 기다리는 비상 정지, hub의 WebSocket. 이 WebSocket은 hub의 다른 메시지를 막지 않고 hub의 요청을 enclave 연결(`server/api/enclave_link.py`: vsock, 개발 시 TCP)로 enclave에 넘기며, 봉인된 사진은 그대로 S3에 저장합니다(`server/api/store.py`, `s3_bucket`).
- **enclave:** enclave 프로그램(`nova enclave`, `server/enclave/main.py`): 설정과 임시 AWS 자격 증명을 담은 `init` 후, `ai_engine` 기반 핸들러가 요청마다 하나씩 응답하며, 자율성 정책(`decide`, FR-06)을 포함합니다. `FakeEngine`으로 TCP에서 테스트했습니다(`tests/contract/test_enclave_link.py`). 아직 Nitro Enclave 안에서 실행하지는 않았습니다.
- **봉인 (C-05):** hub가 사진을 봉인하고(`hub/seal.py`) enclave가 엽니다(`server/enclave/unseal.py`). 형식은 `common/sealing.py`에서 공유합니다. [봉인된 사진](../server/README.md#봉인된-사진)을 참고하십시오.
- **hub 응답:** Reader(`hub/camera.py`)가 단계마다 사진 한 장을 찍어 봉인하고, `hub/answers.py`가 enclave에 결정, 안전 게이트(`people`), 카메라 확인을 요청합니다. 응답이나 사진이 없으면 안전한 쪽을 택합니다(제안만, 누르지 않음, 불확실). 가짜 KMS와 `FakeEngine`으로 orchestrator부터 enclave 핸들러까지 테스트했습니다(`tests/contract/test_hub_to_enclave.py`). `refind`는 매번 누르기 전에 저장된 박스 위치에서 조작부를 다시 찾습니다(FR-09). 데모 시나리오(`--demo-scenarios`)는 여전히 고정된 응답을 줍니다. Nitro Enclave가 떠 있지 않을 때 데모를 진행하는 방법이며, enclave 밖에서는 어떤 사진도 열리지 않기 때문입니다.

`server/deploy/`의 Dockerfile과 Kubernetes 매니페스트는 아직 실행하지 않았습니다.

## 실행

저장소 루트에서 실행합니다.

```bash
uv sync --extra server --extra hub        # Python 3.11
uv run pytest                              # 테스트, import 규칙 포함
uv run ruff check . && uv run ruff format --check .
uv run nova hash-password               # APP_PASSWORD_HASH 값을 출력
```

데모 집을 사용해 server와 hub를 한 머신에서 실행합니다(대시보드 개발용):

```bash
export HUB_TOKEN=dev APP_PASSWORD_HASH='<from hash-password>'
uv run nova seed-demo                   # 한 번만; 처음부터 다시 하려면 data/hub/app.db 삭제
uv run nova server --port 8000
uv run nova hub --stdout --demo-scenarios --server-url ws://127.0.0.1:8000/ws/hub
```

**명령 하나로 데모 실행.** `scripts/demo.sh up`은 새 데모 집, server, 데모 시나리오를 켠 hub, 대시보드(`server/dashboard`, `npm run dev:real`)를 시작하며, Ctrl-C로 모두 멈춥니다. 다른 터미널에서 `scripts/demo.sh play 1`은 시나리오 1을, `scripts/demo.sh play 3`은 짧은 시나리오 3을 재생하며, 각각 아래와 같이 판정됩니다. 처음 `up`할 때 앱 비밀번호를 묻고 그 해시만 `data/demo.env`에 보관합니다. 로그는 `data/demo/`에 저장됩니다. `--keep-db`는 기록을 유지하고, `--no-web`은 대시보드를 제외합니다.

**Windows에서의 hub** (데모 노트북이 Windows일 수 있습니다). [uv](https://docs.astral.sh/uv/)와 Node.js를 설치한 뒤 PowerShell에서:

```powershell
uv sync --extra server --extra hub
.\scripts\demo.ps1 up          # -KeepDb, -NoWeb은 위와 같음; 스크립트가 차단되면:
                               # powershell -ExecutionPolicy Bypass -File .\scripts\demo.ps1 up
.\scripts\demo.ps1 play 1      # 두 번째 창에서; 그다음 play 3
```

`demo.sh`와 같은 일을 하며 `data\demo.env`를 공유합니다. Windows에서 `camera_api: auto`는 DirectShow로 카메라를 열며, 노출 잠금도 함께 적용됩니다(FR-08). 그곳에서 OpenCV의 기본값(Media Foundation)은 카메라를 느리게 열고 노출 값을 받지 않습니다. Arduino를 쓰려면 `settings/hub.yaml`에 `serial_port`(Arduino IDE에 표시되는 포트, 데모 노트북에서는 `COM6`)를 설정하십시오. `demo.ps1`은 아직 Windows에서 실행해 보지 않았습니다. 처음 시도할 때 무언가 멈추면 `data\demo\*.err.log`를 확인하십시오.

`--demo-scenarios`를 켜면 `POST /scenarios/new_control/start`(데모 시나리오 1) 또는 `one_press`(시연하는 그대로의 데모 시나리오 3: Wi-Fi로 TV와 히터를 끄고, 조명 하나를 한 번 누름, 약 15초)가 실제 orchestrator를 거쳐 고정된 응답을 재생합니다. `leave_home`은 모든 실패 경로를 포함한 시나리오 3으로, 대시보드와 테스트용입니다. `/ws/app`에서 지켜볼 수 있습니다. 이 플래그가 없으면 해당 경로는 404로 응답합니다.

**시나리오 판정.** server와 hub가 실행 중일 때 `nova judge`는 대시보드처럼 API를 통해 시나리오 1과 짧은 시나리오 3을 재생하고(`--scenario all`은 `leave_home`을 추가), 거주자의 역할을 수행하며(질문을 승인하고, 불확실한 실행을 한 번 재시도), 발표 자료용 수치와 함께 통과 또는 실패를 출력합니다: 트리거부터 첫 누르기까지, 누르기부터 확인 응답까지, 확인 성공률(`common/judge.py`). 또한 모든 실행에서 안전 규칙을 확인합니다: 각 누르기 직전의 게이트 통과(C-04), 최대 2회 누르기(FR-11), 불확실 후 누르기 없음(FR-08), 무선 우선(C-09).

```bash
JUDGE_PASSWORD=... uv run nova judge --url http://127.0.0.1:8000 --speed 20     # 빠른 확인
JUDGE_PASSWORD=... uv run nova judge --speed 1 --rounds 5 --json judge.json      # 발표 자료용 수치
```

모두 통과하면 종료 코드 0, 확인이 하나라도 실패하면 1입니다. `--speed 1`의 수치만 유효하며, 데모 장비에서는 실제 손의 동작 시간이 포함됩니다.

세션 쿠키는 `Secure`이고 `SameSite=Strict`이므로, 대시보드는 자신의 개발 서버 프록시를 통해 server를 호출합니다(Vite의 경우: `server.proxy`가 `/api`를 `http://127.0.0.1:8000`으로 보내고 ingress처럼 `/api`를 제거합니다). 브라우저는 `http://localhost`에서 `Secure` 쿠키를 허용합니다.

같은 구성이 AWS의 공용 개발 인스턴스에서도 실행되며, 사용하지 않을 때는 정지해 둡니다: [`server/deploy/dev-ec2/`](../server/deploy/dev-ec2/README.md).

AWS에서는: `server/deploy/README.md`에 따라 EC2 인스턴스를 설정한 뒤, 그곳에서 `kubectl apply -k server/deploy/k8s`를 실행합니다. hub는 집의 노트북에서 실행됩니다:

```bash
HUB_TOKEN=... APP_PASSWORD_HASH=... uv run nova hub
```

API와 hub의 WebSocket은 `https://<domain>/api`에, Grafana는 `https://grafana.<domain>`에 있습니다. 도메인은 아직 정해지지 않았습니다.

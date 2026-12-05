# training

오프라인: 모델은 팀 데이터셋과 합성 렌더로 팀 노트북(Apple M2 Pro, `mps`의 PyTorch)에서 한 번 학습한 뒤 enclave 이미지에 복사합니다. 여기서는 어떤 것도 거주자의 데이터로 학습하지 않습니다.

이 폴더는 하나의 Python 프로젝트입니다. `ai_engine/`은 enclave가 실행하는 패키지이고, 나머지 폴더는 그 모델을 만들고 평가합니다.

```text
training/
├── ai_engine/       # enclave가 호출하는 Engine (pip install .); 테스트용 FakeEngine
├── detector/        # FR-01: YOLO11n 조작부 탐지기: 데이터셋 구성, 학습, 최종 테스트
├── state/           # 스위치 켜짐/꺼짐 분류기 (YOLO11n-cls)
├── linker/          # FR-02: 조작부가 어떤 기기를 켜고 끄는지 (prior.json), 실행 시뮬레이터
├── effect_check/    # FR-08: 전후 확인 (밝기 측정, 학습된 MobileNet)
├── lights/          # 데모 방의 천장등 탐지기, hard negative로 학습
├── synthetic/       # 학습용 스위치 패널의 Blender 렌더
├── demo/            # 브라우저 카메라 데모와 녹화된 방 둘러보기
├── reports/         # 모델 카드와 점수
├── tests/           # FR-01, FR-02, Engine 테스트, 모델 파일이나 집 사진 불필요
├── settings.yaml    # 모든 수치와 경로 (C-12)
└── settings.py      # 스크립트용으로 settings.yaml을 불러옴
```

사진은 비공개 [dataset](https://github.com/sweg9/dataset) 저장소에 있습니다: 저장소 루트의 `dataset/`에 clone하면 `paths.dataset_root`(`training/`에서 `../dataset`)가 찾습니다. 이 폴더는 git에서 무시되며, 그곳의 `synthetic/` 렌더도 마찬가지입니다. 학습된 가중치는 NOVA_AI의 [`models-lfs`](https://github.com/sweg9/NOVA_AI/tree/models-lfs) 브랜치에 있습니다. `models/`(git에서 무시됨)에 넣으십시오.

## enclave용 인터페이스

enclave 프로그램(`server/enclave/`)은 이 패키지를 import하고 하나의 `ai_engine.Engine` 객체를 통해 호출합니다. hub와 server는 이 패키지를 import하지 않습니다. enclave는 시작할 때 vsock으로 설정을 받으므로, 어떤 이미지에도 설정이 들어 있지 않습니다. 호출, 결과, 필요한 설정은 위키에 있습니다: [ai-engine interface](https://sweg9.github.io/NOVA_document/api/ai-engine).

```python
import yaml
from ai_engine import Engine

engine = Engine.load(yaml.safe_load(settings_text))   # enclave는 settings_text를 vsock으로 받음
controls = engine.detect_controls(frame)              # frame: uint8 BGR 배열
guesses = engine.link_guess(controls, "living_room")
```

| 호출 | 현재 상태 |
|---|---|
| `detect_controls`, `link_guess`, `is_clear`, `measure_change`, `find_people`, `plan_press` | 동작합니다. `detect_controls`와 `find_people`은 `models/`(git에서 무시됨)에 가중치가 있어야 하며, 없으면 `EngineError`를 발생시킵니다. 따라서 모델이 없는 상황이 "아무것도 없음"으로 읽히지 않습니다 |
| `check_effect` | `light`에 대한 밝기 측정(조명 영역, 그다음 두 번째 확인으로 전체 프레임). `fan`은 `check.fan` 임계값을 측정하기 전까지 `unsure`로 응답합니다. `check.learned: true`이면 학습된 MobileNet 확인(`paths.effect_weights`)이 조명의 주 확인이 됩니다 |
| `detect_devices` | 데모 방의 천장등 탐지기(`models-lfs` 브랜치의 `models/light-yolo11n-hn2.pt`). 클래스 `ceiling_light`는 `devices.types`를 통해 `light`로 이름 붙습니다 |
| `read_state` | 벽 스위치용 YOLO11n-cls(`models/state-yolo11n-cls.pt`, `state/train.py`로 학습). 다른 종류는 `unknown`으로 남습니다 |
| `refind_control` | 종류와 위치로: 중심이 최대 `refind.max_shift`만큼 움직인 같은 종류. 이미지 지문은 없습니다(DINOv2는 2026-12-03에 제외) |

`ai_engine.testing.FakeEngine`은 enclave 프로그램의 테스트를 위해 스크립트대로 응답합니다. 패키지는 `pip install .`로 단독 설치됩니다(YOLO를 쓰려면 `[models]` 추가). `python -m pytest`는 모델 파일 없이 테스트를 실행합니다.

## 모델

조작부 탐지기(YOLO11n), 조명 탐지기, 연결 추정, 전후 효과 확인, 그리고 카메라 데모(FR-01, FR-02).

| 모델 | 카드 |
|---|---|
| 조작부 탐지기, 사용 중 (`paths.detector_weights`) | [reports/yolo11n-640-touch2x.md](reports/yolo11n-640-touch2x.md) |
| 조작부 탐지기, 이전 버전 | [reports/yolo11n-640-synth.md](reports/yolo11n-640-synth.md) |
| 천장등 탐지기 | [reports/light-yolo11n-hn2.md](reports/light-yolo11n-hn2.md) |

```bash
pip install -r requirements.txt                 # Python 3.11
python detector/build_yolo.py                   # ../dataset과 ../synthetic/evidence 필요; ../synthetic/demo 렌더
python detector/train.py
python linker/linker.py --fit --eval
python effect_check/learned.py --train --eval
python linker/sim.py --checker learned --only syn-e41 syn-e42
python demo/server.py                           # http://localhost:8000, Chrome에서 카메라
python -m pytest tests                          # FR-01, FR-02 테스트, 집 사진 불필요
python detector/eval_test.py NAME WEIGHTS       # 선택한 모델의 최종 테스트 점수 (한 번만)
python demo/video_run.py VIDEO.MOV OUT_DIR      # 녹화된 방 둘러보기를 데모 파이프라인으로 처리
```

조명 탐지기(`lights/train/`). 프레임과 라벨은 저장소 밖의 `paths.light_work`에 둡니다(C-05):

```bash
python lights/train/label_frames.py extract VIDEO...
python lights/train/finalize.py boxes && python lights/train/finalize.py write
python lights/train/train_light.py train
python lights/train/hard_neg.py write --v2 && python lights/train/hard_neg.py train --v2
python lights/train/hard_neg.py compare 0.4 --v2
```

설정은 `settings.yaml`에 있습니다(C-12). 가중치는 `models/`에 두며 git에서 무시됩니다.
합성 렌더: Blender 5.2에서 `synthetic/run_par.sh`.

### 데모 침실 세트 (각자 머신에서 렌더)

데모 방의 합성 사진입니다: 모든 씬은 침실이고, 모든 키는 천장등을 켜고 끕니다
(`bedroom_ceiling_light`, `bedroom_ceiling_light_2`). 대부분의 판은 조명이 꺼져 있을 때 표시등이 켜지는
평평한 터치 패널이며, 많은 사진이 근접 촬영입니다. 시드 61-70, 사진 약 300장.

이미지는 git에 없습니다(C-05). `python detector/build_yolo.py`가 빌드 전에 빠진 시드 폴더를
`../synthetic/demo`에 렌더하므로, Blender 4.5 이상만 있으면 됩니다:

```bash
export BLENDER=/path/to/blender                # 또는 settings.yaml에 synthetic.blender 설정
python synthetic/render.py                     # 선택: 세트만 따로 렌더 (약 30분)
python detector/build_yolo.py --no-render      # 데모 세트 없이 빌드
```

같은 시드는 어느 머신에서나 같은 씬과 라벨을 만듭니다. 시드, 씬 개수, 플래그는
`settings.yaml`의 `synthetic` 아래에 있습니다.

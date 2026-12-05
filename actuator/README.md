# actuator

손: 조작부까지 가서 누르는 부분입니다. hub는 Robot Abstraction Layer(`hub/ral/`)를 통해서만 이를 구동하므로, 실제 보드, 시뮬레이터, 스크립트를 서로 바꿔 쓸 수 있습니다(C-13).

```text
actuator/
├── firmware/            # Arduino Nano: BTS7960 드라이버로 리니어 액추에이터 구동, USB로 한 줄에 명령 하나
│   ├── actuator/        # actuator.ino: PRESS, RELEASE, STOP, RESET; 보드가 한 번 밀기를 2000 ms로 제한
│   └── bench/           # bench.ino: 벤치 테스트, 액추에이터 하나를 20 mm 밀고 되돌리기를 무한 반복
└── simulator/           # 벽 스위치를 누르는 카메라 로봇의 Unity 및 웹 시뮬레이터
    ├── Assets/          # 씬, 런타임 스크립트, 모델과 머티리얼
    ├── BlenderSrc/      # 로봇과 가구 모델을 생성하는 Blender 스크립트
    └── web/             # 같은 빠른 데모를 브라우저(three.js)에서 실행, hub로 구동 가능
```

| `settings/hub.yaml`의 RAL `hand` | 구동 대상 |
|---|---|
| `linear_actuators` | 시리얼로 연결된 `firmware/`의 Arduino ([firmware/README.md](firmware/README.md)) |
| `unity_sim` | WebSocket으로 연결된 웹 시뮬레이터 ([simulator/README.md](simulator/README.md)) |
| `script` | 없음: 누르기를 기록만 하며, 테스트와 하드웨어 없는 데모에 사용합니다 |

프로토타입에서 로봇은 카트 위의 리니어 액추에이터이며, 팀원이 조작부까지 옮기고 사진은 Logitech StreamCam으로 찍습니다.

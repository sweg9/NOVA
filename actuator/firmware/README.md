# 펌웨어

손을 위한 Arduino 스케치입니다. 집 노트북의 hub는 USB 시리얼로 보드와 통신합니다(`settings/hub.yaml`의 `serial_port`, `hand: linear_actuators`와 함께). server 이미지에는 포함되지 않습니다: `Dockerfile`은 `src/`와 `settings/server.yaml`만 복사합니다.

| 스케치 | 하는 일 |
|---|---|
| `actuator/actuator.ino` | 손: hub로부터 아래의 시리얼 명령을 읽습니다(`hand: linear_actuators`) |
| `bench/bench.ino` | 벤치 테스트: 리니어 액추에이터 하나를 20 mm 밀었다가 되돌리며, 양 끝에서 1초씩 쉽니다(왕복 약 7초). 무한 반복합니다. 명령은 읽지 않습니다 |

## 보드

- Arduino Uno급 AVR 보드(`arduino:avr` 코어). 5번과 6번 핀은 PWM 핀이어야 합니다.
- 보드와 리니어 액추에이터 사이에 별도 모터 전원을 가진 BTS7960 모터 드라이버를 둡니다. 보드와 드라이버의 접지를 연결하십시오.
- 업로드: Arduino IDE에서 `actuator/actuator.ino`(또는 `bench/bench.ino`)를 열고(스케치는 같은 이름의 폴더 안에 있어야 합니다), 보드와 포트를 선택한 뒤 업로드합니다.

## 핀 배선

| Arduino 핀 | BTS7960 | 역할 |
|---|---|---|
| 5 (PWM) | `RPWM` | A1 전진(밀기), 최대 듀티 |
| 6 (PWM) | `LPWM` | A1 후진, 최대 듀티 |
| 7 | `R_EN` | A1 활성화, high 유지 |
| 8 | `L_EN` | A1 활성화, high 유지 |
| 9, 10, 11, 12 | 두 번째 BTS7960 | A2, 같은 순서의 같은 역할. 벤치에는 아직 배선되지 않았습니다 |
| `LED_BUILTIN` | 없음 | 액추에이터가 움직이는 동안 켜집니다 |

- 이동 거리는 측정이 아니라 시간으로 정합니다. `bench.ino`에서 `moveMm`은 모터를 최대 듀티로 `mm / SPEED_MM_S`초 동안 돌립니다. `SPEED_MM_S`(8 mm/s)는 추정값입니다. `actuator.ino`에서는 hub가 밀기 시간을 ms로 줍니다(`hub/orchestrator.py`의 `PUSH_MS`, 2000 ms, 보드의 상한: 멀티탭에서는 아직 측정하지 않았습니다. 2026-11-26에 멀티탭이 벤치에 없었기 때문이므로, 이 시간 안에 스위치가 눌리도록 장착 거리를 맞추십시오. 그 뒤 `RELEASE` 전까지 `HOLD_S`, 2초 동안 밀린 상태로 머뭅니다). 후진은 밀기 시간의 1.2배에 100 ms를 더한 시간 동안 돌아, 액추에이터가 항상 끝 스위치에 닿고 위치가 어긋나지 않습니다.
- 한 번에 방향 핀 하나만 구동합니다. 다른 핀은 먼저 0으로 설정합니다.

## 시리얼 명령 형식

양쪽에 구현되어 있습니다: `actuator/actuator.ino`와 `hub/ral/linear_actuators.py`(RAL: `press`, `release`, `stop`, `hub/ral/base.py`). 테스트: `tests/hub/test_linear_actuators.py`, 스케치처럼 응답하는 가짜 보드를 사용합니다.

- 115200 baud, 8N1. 한 줄에 명령 하나, ASCII, `\n`으로 끝납니다. 보드는 각 명령에 한 줄로 응답합니다. 시작할 때 `READY`를 출력합니다(Uno는 포트가 열리면 재시작하므로 hub는 2초 기다립니다).
- 응답에는 명령과 액추에이터 이름이 들어가므로, `PRESS`가 아직 응답을 기다리는 동안에도 `STOP`이 전달될 수 있습니다: `OK <command> [<actuator>]` 또는 `ERR <command> [<actuator>] <reason>`.

| 명령 | RAL 호출 | 보드 동작 | 응답 |
|---|---|---|---|
| `PRESS <actuator> <push_ms>` | `press(actuator, push_ms)` | `push_ms`(1~2000) 동안 밀고, 그대로 유지 | 밀기가 끝나면 `OK PRESS A1` |
| `RELEASE <actuator>` | `release(actuator)` | 시작 위치로 복귀 | 돌아오면 `OK RELEASE A1` |
| `STOP` | `stop()` | 모든 모터를 즉시 끔, 동작 도중에도 (FR-10) | 끊긴 동작에 대해 `ERR PRESS A1 stopped`, 이어서 `OK STOP` |
| `RESET` | `reset()`, 그다음 `press` | 모든 액추에이터를 끝까지 되돌린 뒤 다시 `PRESS`를 받음 | 돌아오면 `OK RESET` |
| `PING` | 없음 | 아무것도 하지 않음 | `OK PING`, `STOP` 이후에는 `OK PING stopped` |

| `ERR` 사유 | 언제 |
|---|---|
| `stopped` | `STOP` 이후 `RESET` 전에 `PRESS` 또는 `RELEASE` (C-04) |
| `busy` | 해당 액추에이터가 아직 움직이는 중이거나, `RESET`이 모두 되돌리는 중 |
| `bad_ms` | `push_ms`가 없거나 1~2000 범위를 벗어남 |
| `not_back` | 액추에이터가 아직 나와 있는데 `PRESS`: 먼저 `RELEASE` |
| `unknown_actuator`, `unknown_command` | 액추에이터가 없으면 `?`로, 명령을 모르면 명령이 `?`로 표시됩니다 |

보드 자체의 안전 장치이므로, hub나 USB 연결이 끊겨도 손은 멈춥니다(C-04, 위키 Stack):

- 한 번 밀기는 2000 ms로 제한됩니다(`MAX_PUSH_MS`).
- `RELEASE` 없이 5초(`HOLD_MAX_MS`) 동안 나와 있는 액추에이터는 스스로 돌아가고 `EVT RELEASE A1 hold_timeout`을 출력합니다.
- `STOP` 이후에는 `RESET` 전까지 아무것도 움직이지 않습니다. hub는 정지 후 거주자가 새로운 일을 시작할 때만(orchestrator가 `reset()` 호출) 안전 게이트를 통과한 누르기 직전에 `RESET`을 보냅니다. Arduino의 리셋 버튼을 눌러도 움직이지 않고 정지 상태가 해제됩니다.

## 수동 조작

`nova hand`는 hub 없이 보드와 통신합니다(hub가 포트를 점유하므로 먼저 hub를 멈추십시오). `settings/hub.yaml`의 `serial_port`와 `actuators`, 또는 `--port`를 읽습니다.

```sh
uv run nova hand ping
uv run nova hand press A1               # hub처럼: 2000 ms 밀기(PUSH_MS), 스위치 위에서 2초(HOLD_S), 복귀
uv run nova hand press A1 --ms 1500 --hold-s 1   # 다른 시간, 패널에서 조정할 때
uv run nova hand press A1 --hold        # 누르고 나와 있는 상태 유지 (5초 후 스스로 돌아감)
uv run nova hand release A1
uv run nova hand stop
uv run nova hand reset                  # 정지 후: 모두 되돌리고 다시 PRESS를 받음
```

`nova hand`는 실행할 때마다 포트를 열고, 포트를 열면 Uno나 Nano가 재시작합니다(약 1.5초 후 `READY` 출력). 따라서 이전 명령의 `stop`은 다음 명령 때 사라집니다. 또한 `press --hold` 후 5초 안에 `release`를 보내면 액추에이터가 나와 있는 상태에서 보드가 재시작됩니다: 보드는 움직이지 않고 `OK RELEASE`로 응답하므로, 5초를 기다리거나(스스로 돌아갑니다) `reset`을 보내십시오. hub는 포트를 계속 열어 두므로, hub의 `STOP`은 `RESET`까지 유지됩니다.

hub에서는: `settings/hub.yaml`에 `hand: linear_actuators`와 `serial_port`(Windows에서는 데모 노트북의 `COM6` 또는 Arduino IDE나 장치 관리자에 표시되는 포트, Mac에서는 Uno의 경우 `/dev/cu.usbmodem…`, `ls /dev/cu.*`)를 설정합니다. `go_to_spot`은 로그만 남깁니다: 팀원이 액추에이터를 들거나 밀고, orchestrator는 이동을 2초 동안 표시합니다. 앱에서 발표자의 확인을 기다리는 기능(위키 Modules)은 구현되지 않았습니다.

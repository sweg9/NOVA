# simulator

카메라를 갖춘 가정용 로봇이 벽 스위치를 인식하고 능동형 루틴의 일부로 조작하는 Unity 시뮬레이터 데모입니다. 현대식 주택 씬에서 탐지부터 학습까지 전체 과정을 보여 줍니다.

## 과정

| 단계 | 일어나는 일 |
|---|---|
| S1 | 로봇 카메라 영상에서 후보 스위치를 탐지 |
| S2 | 각 스위치를 기기에 매핑하고 테스트 펄스로 검증 |
| S3 | 사용자에게 루틴을 제안 (자동 모드에서는 자동 승인) |
| S4 | 루틴을 트리거하고 의도를 해석 |
| S5 | 제어 채널 선택 (무선 우선, 물리적 누르기는 대체 수단) |
| S6 | Safety Guard 확인 후 팔 경로 계획과 누르기 |
| S7 | 결과로 채널 성공 추정치를 갱신 |

## 실행

- Unity 6000.5.4f1, built-in render pipeline, Mono
- 프로젝트를 열고 Play를 누릅니다. 씬은 런타임에 스스로 구성됩니다(`Assets/Scripts/Bootstrap.cs`).
- 로봇 모델 두 가지(`Assets/Scripts/RobotRig.cs`): **CLOiD**는 두 팔을 가진 원래의 실물 같은 로봇입니다. **Robot arm demo**(`tracked`)는 수직 레일이 달린 무한궤도 베이스이며, 레일 위의 캐리지에 웹캠과 정면으로 곧게 누르는 피스톤 액추에이터가 달려 있습니다. 시작 화면에서 어느 쪽을 실행할지 묻고(선택은 기억됩니다), M을 누르면 시작 화면으로 돌아갑니다. Player 빌드는 `-robot tracked|cloid`도 받습니다.
- 에디터 메뉴 `CLOiD > Setup project`는 머티리얼과 씬을 다시 생성합니다.
- 빠른 데모: 스위치 하나(SW-01)가 인식되어 거실 조명에 매핑되고, 저녁 귀가 트리거가 발생하며, WIFI 채널(스마트 플러그)이 실패하면 로봇이 직접 스위치를 누르고 CV로 조명을 확인합니다. Player 빌드는 `-quickdemo`를 받습니다.
- 발표용 웹 데모: 브라우저에서 `web/index.html`을 엽니다(Unity와 인터넷이 필요 없습니다. three.js r149가 `web/vendor`에 포함되어 있습니다). 두 로봇 중 어느 쪽으로든 같은 빠른 데모를 실행합니다. H를 누르면 스위치 근처에 사람을 두어 Safety Guard의 취소를 보여 줍니다.
- hub로 구동(C-13, FR-11): `settings/hub.yaml`에 `hand: unity_sim`을 설정해 hub를 시작한 뒤 `web/index.html?hub=ws://127.0.0.1:8765`(`sim_port`)를 엽니다. hub의 RAL이 `go_to_spot`, `press`, `release`, `stop`, `reset`을 보내고 페이지가 각각에 응답합니다(메시지는 `hub/ral/unity_sim.py`에 있습니다). 위치는 `living_wall_1`(SW-01, 펜던트 조명), `living_panel`(SW-02의 A1, 스탠드 조명; TG-01의 A2, 선풍기), `living_strip`(PS-01, 선풍기에 전원을 공급하는 멀티탭)이며, 그 밖의 위치는 패널에 표시됩니다. 정지 후에는 펌웨어와 마찬가지로 hub가 리셋할 때까지 페이지가 누르기를 거부합니다. Unity 빌드는 아직 hub에 연결되지 않습니다.
- 헤드리스 빌드: `-executeMethod Setup.Build`(macOS)와 `Setup.BuildWin`(Windows)이 `Builds/`에 출력합니다.

## 조작

| 키 | 동작 |
|---|---|
| W A S D / 방향키 | 로봇 주행 (Shift로 달리기) |
| 바닥 클릭 | A* 경로 탐색으로 그곳까지 걷기 |
| Space | 빠른 데모 시작 또는 정지 (약 25초) |
| L | 전체 데모 시작 (약 4분) |
| R / G | 저녁 / 취침 루틴 실행 |
| H | 위험 요소 투입 (스위치 근처의 사람) |
| C / F / V | 카메라 / 전체 보기 / 로봇 시점 전환 |
| Q / E, 마우스 오른쪽 버튼 | 카메라 궤도 회전 |
| 1 / 2 (시작 화면) | 로봇 선택: CLOiD 또는 robot arm demo |
| M | 로봇을 고르는 시작 화면으로 돌아가기 |
| T | 월드 초기화 |
| Esc | 현재 임무 취소 |

## 구성

- `Assets/Scripts` 런타임 코드: 집, 로봇 리그, 인식과 과정 디렉터, HUD, 카메라
- `Assets/Editor` 프로젝트 설정, 빌드, 플레이 모드 자동화
- `Assets/Resources` FBX 모델과 베이크된 머티리얼
- `BlenderSrc` 모델을 생성하는 Blender 스크립트(`lib.py`가 FBX를 내보냄)와 원본 `.blend`


# AWS 설계의 짧은 테스트

**2026-11-26에 실행했고 처음부터 끝까지 동작했습니다:** 노트북 카메라로 찍은 사진을 hub에서 KMS로 봉인했고,
사진은 열리지 않은 채 server를 통과해 Nitro Enclave 안에서만 열렸으며(KMS가 PCR0을 확인), enclave의
YOLO가 노트북 앞의 사람을 찾아 안전 게이트가 이동을 취소했습니다(C-04, C-05, FR-10).
m6i.xlarge를 약 1시간 사용한 뒤 모두 삭제했습니다. 이 실행에서 찾아 고친 문제: uvloop는 vsock을 쓸 수 없음(server는
이제 표준 asyncio 루프에서 실행됨), KMS 실패가 hub의 태스크를 종료시킴(이제는 사진이 집에 남음),
2 GiB를 넘는 enclave 이미지, enclave 안의 PATH, allocator와 함께 쓰는 linuxkit의 메모리.

서울 리전의 `m6i.xlarge` 하나를 몇 시간 사용하고 바로 삭제합니다: k3s의 server pod, vsock으로 연결된 실제
Nitro Enclave 안의 enclave 프로그램, 노트북에서 KMS로 봉인하고 enclave 안에서만 여는 사진
(C-05). 인스턴스가 실행되는 동안 시간당 약 $0.25이며, 끝나면 아무것도 남지 않습니다. 전체 배포
(도메인, TLS, 대시보드, 로깅, ml-engine pod)는 `deploy/README.md`에 있습니다.

이 테스트가 생략하는 것: TLS와 도메인(포트 80의 평문 HTTP), 대시보드, Loki와 Grafana, Nitro
Enclaves device plugin(enclave는 호스트에서 systemd로 실행됨). 조작부 탐지기와 효과 확인은
아직 저장소에 가중치가 없으므로, enclave는 사람 탐지기(COCO `yolo11s`)만 불러오고 다른 모델
단계는 안전한 쪽으로 응답합니다.

```bash
deploy/aws-test/launch.sh            # KMS 키, 인스턴스 역할, 인스턴스; 주소를 출력
deploy/aws-test/setup.sh <address>   # 그곳에서 kmstool, enclave 이미지, EIF, server를 빌드 (30-45분),
                                     # 그다음 해당 enclave의 PCR0만 그 키로 Decrypt하도록 허용
deploy/aws-test/hub-test.sh <address>   # 직접 연 터미널에서: 이 노트북의 hub를 테스트 server에 연결
deploy/aws-test/teardown.sh          # 인스턴스, 역할, 키 삭제 (키는 7일 후)
```

`hub-test.sh`는 `setup.sh`가 출력한 HUB_TOKEN과 테스트 앱의 비밀번호를 묻습니다. 그다음 다른
터미널에서 로그인하고 로봇을 어딘가로 보냅니다: 이동 전의 안전 게이트가 노트북 카메라로 사진을 찍어
KMS로 봉인하고, enclave가 이를 열어 사람을 찾습니다(FR-10):

```bash
curl -si http://<address>/api/login -H 'content-type: application/json' -d '{"password":"..."}' | grep -i set-cookie
curl -s http://<address>/api/robot/route -H 'content-type: application/json' -H 'Cookie: session=...' \
  -d '{"stops":["living_wall_1"]}'
```

인스턴스에서: `sudo nitro-cli describe-enclaves`, `kubectl -n sweg9 logs deploy/server`.
`sudo nitro-cli console --enclave-name ml-engine`은 디버그 모드에서만 동작하는데, 테스트는 디버그 모드를 쓰지 않습니다(디버그 모드에서는
PCR이 0이 되어 KMS가 거부합니다).

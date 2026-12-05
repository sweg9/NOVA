# server

AWS에서 실행되는 모든 것입니다: k3s를 갖춘 EC2 인스턴스 하나와, 같은 인스턴스의 Nitro Enclave입니다. server는 기록을 보관하지 않으며, 기록은 집의 hub가 보관합니다.

```text
server/
├── api/                 # `nova server`: k3s 위의 FastAPI
│   ├── main.py          # 앱, 로그인 제한, 헬스 체크
│   ├── routes/          # API 명세의 모든 경로, hub로 중계 (hub가 오프라인이면 503)
│   ├── hub_gateway.py   # hub의 단일 WebSocket
│   ├── enclave_link.py  # hub의 요청을 vsock으로 enclave에 전달 (개발 시 TCP)
│   ├── store.py         # 봉인된 사진을 그대로 S3에 저장
│   ├── live.py          # 대시보드로 보내는 실시간 이벤트
│   ├── openapi/         # backend-server.yaml: API 계약; dashboard-proposed.yaml: 요청된 경로
│   └── Dockerfile       # server 이미지 (저장소 루트에서 빌드)
├── enclave/             # `nova enclave`: Nitro Enclave 안의 프로그램
│   ├── main.py          # 설정과 임시 AWS 자격 증명을 담아 vsock으로 init
│   ├── unseal.py        # 증명된 이미지에 KMS가 내주는 키로 봉인된 사진을 엶
│   ├── handlers.py      # 요청마다 하나의 응답, ai_engine(training/) 기반
│   └── policy.py        # 자율성 정책: 위험도에 따라 실행, 질문, 제안 (FR-06)
├── dashboard/           # 거주자용 대시보드 (Vite, React, TypeScript), 별도 이미지
└── deploy/              # k3s 매니페스트, enclave 이미지, AWS 테스트와 개발 인스턴스
```

| 부분 | 실행 형태 | 하는 일 |
|---|---|---|
| `api` | k3s의 pod | 대시보드의 호출을 hub로, hub의 요청을 enclave로 중계하고, 봉인된 사진을 S3에 저장하며, 모니터링(Grafana, Loki)을 담당합니다. 데이터베이스 없음 |
| `enclave` | 같은 인스턴스의 Nitro Enclave, vsock으로만 접근 | 봉인된 사진을 열고, 모델(YOLO11n, Linker, MobileNet, 사람 탐지기, 계획기)과 자율성 정책을 실행합니다. 응답만 밖으로 나갑니다 |
| `dashboard` | API 옆의 k3s pod | 거주자용 웹 앱. ingress가 `/`는 여기로, `/api`는 API로 보냅니다 |

`api/openapi/backend-server.yaml`의 API 명세는 대시보드와의 계약입니다: 테스트가 경로가 명세와 일치하는지 확인하고, `dashboard/`에서 `npm run api:sync`를 실행하면 명세가 그곳으로 복사됩니다. 배포: [deploy/README.md](deploy/README.md).

## 봉인된 사진

2026-11-25 아키텍처: **Hub: Reader → Encryption → (HTTPS) → server → (vsock) → Enclave: Decryption → ML Engine → Policy.** 봉인되지 않은 사진은 집을 떠나지 않으며, 증명된 enclave만 사진을 열 수 있습니다(C-05; 위키: [Hub messages > Sealed photos](https://sweg9.github.io/NOVA_document/api/hub-messages#sealed-photos)). server와 S3는 암호문만 봅니다.

| 단계 | 위치 | 내용 |
|---|---|---|
| 1. 새 데이터 키 | `hub/seal.py` `KmsDataKeys` | `settings/hub.yaml`의 `kms_key_id`로 KMS `GenerateDataKey`(AES_256): 평문 키와, KMS로 암호화한 같은 키 |
| 2. 암호화 | `hub/seal.py` `seal()` | AES-256-GCM, 무작위 96비트 nonce, 연관 데이터 `nova-seal-v1\|photo_id\|WxH`(`common/sealing.py`). 따라서 다른 id나 크기로 옮겨진 사진은 열리지 않습니다. 평문 키는 버립니다 |
| 3. 전송 | `common/messages.py`의 `Sealed` | `photo_id`, `key`(KMS 암호화), `nonce`, `data`, `w`, `h`, base64. server는 이를 vsock으로 전달하고 그대로 S3에 저장합니다 |
| 4. 이 enclave만을 위한 키 | `server/enclave/unseal.py` `KmstoolKeys` | enclave의 증명 문서(attestation document)로 KMS Decrypt. AWS의 `kmstool_enclave_cli`와 부모 인스턴스의 vsock 프록시를 거칩니다. 키 정책은 게시된 이미지(PCRs)에만 이를 허용합니다 |
| 5. 복호화 | `server/enclave/unseal.py` `unseal()`, `opener()` | AES-256-GCM이 태그와 연관 데이터를 검사한 뒤, JPEG는 `server/enclave/handlers.py`가 ML Engine에 넘기는 프레임이 됩니다. 응답만 밖으로 나갑니다(A-07) |

**구현 및 테스트 완료** (`tests/contract/test_sealing.py`, "증명된" enclave에만 키를 내주는 가짜 KMS 사용): hub부터 enclave까지의 왕복, 메시지에는 암호문만 있음, 사진마다 새 키와 nonce, 변경·이동·크기 변경된 사진은 열리지 않음, 다른 키나 다른 enclave 이미지로는 열 수 없음, 크기가 열린 사진과 일치해야 함, `kms_key_id`가 없으면 사진이 집을 떠나지 않음.

**2026-11-26 실제 AWS에서 실행** (`server/deploy/aws-test/`): `KmsDataKeys`가 실제 KMS 키로 노트북 카메라 사진을 봉인했고, `KmstoolKeys`는 키 정책이 지정한 PCR0을 가진 Nitro Enclave 안에서만 이를 열었습니다. 그때 수행한 단계는 다음과 같습니다:

1. **KMS 키.** 대칭 키를 만들고, 그 id나 alias를 `settings/hub.yaml`의 `kms_key_id`에 넣습니다. 키 정책은 hub의 IAM 사용자에게 `GenerateDataKey`만 허용하고, `Decrypt`는 게시된 enclave 이미지의 `kms:RecipientAttestation:ImageSha384`(PCR0) 조건이 있을 때만 허용합니다. 정책은 [`deploy/README.md`](deploy/README.md)에 둡니다. 새 enclave 이미지마다 바뀝니다.
2. **hub의 AWS 자격 증명.** 집의 hub를 위한 IAM 사용자(또는 역할)로, 해당 키에 대한 `kms:GenerateDataKey`만 가지며, 환경 변수에서 읽고 절대 커밋하지 않습니다(C-10).
3. **Reader** (`hub/camera.py`): 구현 완료. 사진 한 장, 최대 `photo_max_side` px, JPEG, `new_id("ph")`로 만든 `photo_id`, `data_keys(settings)`로 봉인합니다. `SealError`가 나면 해당 단계는 안전한 쪽을 택하고 아무것도 보내지 않습니다.
4. **enclave 이미지.** 프로그램은 구현되었습니다(`server/enclave/main.py`: server가 `init`에서 인스턴스 역할의 임시 자격 증명을 보내고, `build_handlers`가 `settings/enclave.yaml`의 `kms_region`, `kms_proxy_port`, `kmstool_timeout_s`로 `KmstoolKeys`를 만듭니다). 이미지는 `server/deploy/enclave/Dockerfile`(`/app/kmstool_enclave_cli`의 `kmstool_enclave_cli`, ai-engine, 2 GiB 미만을 유지하기 위한 CPU 전용 torch)이며, `nitro-cli build-enclave`로 빌드합니다. KMS용 `vsock-proxy`는 부모 인스턴스에서 실행됩니다(테스트에서는 systemd로, 전체 경로에서는 `ml-engine` pod에서).
5. **AWS에서의 테스트:** 노트북에서 실제 키로 봉인하고 enclave에서 열기: 2026-11-26 완료. 아직 기록할 것: 부모 인스턴스 자체에서 봉인된 키를 `aws kms decrypt`하면 거부되는지(키 정책은 증명이 있을 때만 Decrypt를 허용합니다).

### 보안 참고 사항

> **주의.** 봉인은 실제 AWS KMS와 실제 Nitro Enclave에서 한 번 실행되었습니다(2026-11-26, `server/deploy/aws-test/`). 이 테스트는 TLS를 생략했으므로 봉인된 사진이 평문 HTTP로 전송되었습니다. 사진은 봉인된 상태였지만 hub 토큰과 세션은 그렇지 않았습니다. 실제 사진에는 TLS를 켜 두십시오(전체 경로: `server/deploy/README.md`).

봉인이 보호하는 것과 보호하지 않는 것:

| | |
|---|---|
| **보호됨** | server, EC2 인스턴스, S3, 네트워크, 그리고 AWS 계정은 있지만 enclave 이미지는 없는 누구로부터든 사진 내용을 보호합니다: 이들은 암호문만 보며, KMS는 증명된 이미지에만 데이터 키를 열어 줍니다(C-05) |
| **보호됨** | 바꿔치기나 옮기기: 봉인된 사진은 자신의 `photo_id`와 크기로만 열리며(GCM 연관 데이터), 한 바이트라도 바뀌면 실패합니다 |
| **보호되지 않음** | hub 자체: hub는 봉인 전의 사진을 가지고 있습니다. 탈취된 hub 노트북은 카메라가 보는 것을 봅니다. 업데이트를 유지하고 집 네트워크에만 두십시오 |
| **보호되지 않음** | 메타데이터: server는 `photo_id`, 크기, 사진을 보낸 시각, 어떤 단계가 요청했는지를 봅니다. 로그는 사진을 `photo_id`로만 가리킵니다(L-07) |
| **보호되지 않음** | hub 메모리의 평문 데이터 키: Python은 이를 지울 수 없으며, `seal()`이 즉시 버립니다 |

이 작업에 참여하는 모두를 위한 규칙:

- **자격 증명을 절대 커밋하지 마십시오** (C-10): AWS 키, `HUB_TOKEN`, `APP_PASSWORD_HASH`, 계정 id가 들어 있는 KMS 키 정책. 이들은 환경 변수나 Kubernetes Secrets에서만 가져옵니다. `settings/hub.yaml`의 `kms_key_id`는 id이며 비밀이 아닙니다.
- `Sealed` 메시지의 `key`, `nonce`, `data`, 평문 데이터 키, 열린 사진을 **절대 로그에 남기거나 출력하지 마십시오**. `photo_id`만 기록합니다.
- **enclave 밖에서 봉인된 사진을 절대 열지 마십시오**, 학습 목적으로도 마찬가지입니다(C-05, 2026-11-24 결정). server나 노트북에서 봉인을 해제하는 "디버그" 경로는 없으며, 추가해서도 안 됩니다.
- **데이터 키나 nonce를 절대 재사용하지 마십시오.** `seal()`은 사진마다 KMS에 새 키를 요청합니다. 이를 유지하십시오.
- **KMS 키 정책은 enclave 이미지를 고정합니다** (`kms:RecipientAttestation:ImageSha384`, PCR0). 새 enclave 이미지는 이 값을 바꿉니다: 이미지와 함께 정책을 갱신하고, 절대 "모든 이미지"로 넓히지 마십시오.
- **형식 변경** (`common/sealing.py`)은 `FORMAT`(`nova-seal-v1`)을 바꿉니다. 그래야 이전 enclave가 새 사진을 잘못 읽지 않고 거부합니다.

**팀이 결정할 사항:** hub가 사진마다 KMS를 호출할지(현재 방식이며 위키에 적힌 대로입니다. 아키텍처 그림에는 아직 Hub → KMS 화살표가 없습니다), 아니면 한 번 받아 둔 KMS 비대칭 공개 키로 봉인해 집의 hub에 AWS 자격 증명이 필요 없게 할지.

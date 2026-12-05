# dashboard

NOVA의 거주자용 대시보드입니다(Vite, React 18, TypeScript, TanStack Query; 위키: [Stack > Web app](https://sweg9.github.io/NOVA_document/overview/stack)). server API(`server/api/`)와만 통신하며, 타입은 그 명세에서 생성합니다.

## 실행

```bash
npm install          # src/api/schema.d.ts와 public/mockServiceWorker.js도 생성
npm run dev          # http://localhost:5173, 브라우저 목(MSW)이 응답
npm run dev:real     # 같은 앱을 실제 server에 연결; /api는 VITE_API_TARGET으로 프록시
npm test             # Vitest, 같은 목 사용
npm run build
```

- **목(mock).** `src/mocks/`가 명세의 모든 경로에 브라우저 안에서 데모 데이터로 응답하므로, server 없이도 앱이 실행됩니다. 페이지 밖으로 나가는 것은 없습니다. 새로고침하면 데이터가 처음부터 다시 시작됩니다. 실시간 WebSocket으로 hub의 순서와 형태(NOVA_backend 0.6.0)에 맞춰 취침 시나리오를 재생하고, 비상 정지, 다시 시도(Try again), 그대로 두기(Leave it), 이동 명령, 상황에 대한 예/아니요 응답에서 hub처럼 동작합니다. 데모 비밀번호: `nova-demo`(목 전용).
- **API 노트.** 0.5.0과 0.6.0에서 채택된 것과 아직 제안 중인 것: [docs/proposed-api.md](docs/proposed-api.md). 실시간 이벤트 타입과 집 지도(`HomeLayout`)는 명세에서 가져와 `src/api/proposed.ts`에 있습니다.
- **실제 server.** `VITE_API_TARGET`의 기본값은 `http://127.0.0.1:8000`입니다: [hub README](../../hub/README.md#실행)에 적힌 대로 server와 hub가 이 컴퓨터에서 실행됩니다(`--demo-scenarios`는 데모 시나리오를 재생합니다). 프록시는 ingress처럼 `/api`를 제거합니다. 클러스터를 쓸 때는 그 `/api`까지 포함하십시오: `VITE_API_TARGET=https://sweg9.localhost:8443/api`. 다른 대상은 `.env.local`에 넣으며, 이 파일은 절대 커밋하지 않습니다(C-10).
- **API 타입.** `api/backend-server.yaml`은 팀의 계약인 `server/api/openapi/backend-server.yaml`의 사본입니다. `npm run api:sync`가 그곳에서 다시 복사하고 타입을 재생성합니다.

## 화면

| 화면 | 상태 | 요구사항 |
|---|---|---|
| 로그인, 로그아웃 | 구현됨 (`/me`, `/login`, `/logout`) | C-10 |
| 안전 바: 비상 정지와 일시 정지, 모든 화면에 표시 | 구현됨. 일시 정지는 `GET /proactive`에서 상태를 읽음 | FR-10, FR-06, C-04, C-06 |
| 홈: 상황, 로봇, 실행, 로봇과 그 경로가 표시된 지도 | 구현됨 (`situation`, `robot`, `visits`, `run.progress`) | FR-05, FR-09 |
| 상황 → 실행: 계획, hub가 물을 때 예/아니요, 기기별 무선 결과, 방문 순서, 누르기 진행 상황 | 구현됨 | FR-05, FR-06, FR-07, FR-09 |
| 실패: 다시 시도, 그대로 두기 | 구현됨 (각 실행의 `resolution`) | C-09, C-08 |
| 매핑: 방별 및 지도 위; 확인 또는 거부 | 구현됨. 기기 변경과 새 확인은 API 경로를 기다리는 중; 지도는 `GET /map`을 기다리는 중 | FR-02, C-08 |
| 로봇 보내기: 지도 위의 순서 있는 정지 지점 | 구현됨 (`POST /robot/route`, `robot.route`) | C-04, C-08 |
| 이력과 통계 | `GET /runs`로 구현됨 | FR-12, C-07 |
| 루틴: 유지, 시간 변경, 삭제, 각 루틴이 얼마나 자율적으로 동작할지 | 구현됨 (`POST /routines/{id}/feedback`) | FR-04, FR-06, C-06, C-03 |

- 실시간 카메라 화면은 없습니다: 영상은 집을 떠나지 않습니다(C-05).

## 배포: 대시보드 이미지

2026-11-25 아키텍처에서 대시보드는 k3s에서 FastAPI 옆에 있는 pod입니다. ingress는 `/`를 대시보드로, `/api`를 FastAPI로(접두사 제거), `grafana.` 서브도메인을 Grafana로 보내므로, 대시보드와 API가 하나의 origin을 공유하고 세션 쿠키는 `SameSite=Strict`를 유지합니다.

```bash
docker build -t nova-dashboard:local .
docker run --rm -p 8080:8080 nova-dashboard:local     # http://localhost:8080, 프로브용 /healthz
```

- **이미지** (`Dockerfile`, `deploy/nginx.conf`): `nginx-unprivileged` 위의 빌드된 앱, 포트 **8080**, 비root(uid 101). 읽기 전용 루트 파일 시스템과 `/tmp` emptyDir로, capability 없이 실행됩니다. 정적 파일만 포함합니다: 비밀 정보 없음, 목 없음(목의 worker는 `dist/`에서 제외), 텍스처가 입혀진 스캔 없음(C-05, C-10). `.dockerignore`가 `local/`과 `.env*`를 빌드 컨텍스트에서 제외합니다.
- **모든 응답의 헤더:** 이 origin만 허용하는 CSP(3D 모델 디코더를 위한 `'wasm-unsafe-eval'`), HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, 카메라와 마이크를 끄는 `Permissions-Policy`. 이 pod에 도달한 `/api/*`는 앱이 아니라 항상 404로 응답합니다.
- **이미지** `ghcr.io/sweg9/nova-dashboard`는 [NOVA_frontend](https://github.com/sweg9/NOVA_frontend) 저장소(`dashboard/`)의 CI가 빌드하고 푸시했습니다.
- **`server/deploy/k8s/server/web.yaml`용**: `containerPort: 8080`; `runAsNonRoot: true`, `readOnlyRootFilesystem: true`, `allowPrivilegeEscalation: false`, `capabilities: {drop: [ALL]}`를 갖춘 `securityContext`; `/tmp`의 `emptyDir`; `/healthz` 프로브; `web` pod에 egress가 없는 NetworkPolicy(브라우저는 ingress를 통해 `/api`에 도달하며, 이 pod를 거치지 않습니다). 그런 다음 `web.yaml`을 `kustomization.yaml`에 추가하고 `ingress.yaml`의 `/` 경로 주석을 해제합니다.

## 지도: 2D 평면도와 3D 모델

지도는 2D와 3D를 전환합니다. 둘 다 같은 데이터(`src/map/model.ts`)를 그리므로, 표시, 연결, 로봇이 같은 위치에 놓입니다.

- **평면도.** `src/mocks/layout.ts`의 방, 직선 벽(빈 틈은 문), 가구 박스로, 지도 팀의 2026-11-24 LiDAR 스캔에서 측정하고 손으로 반듯하게 다듬었습니다. 스위치와 기기 위치는 지도 팀이 표시하기 전까지 추정값입니다.
- **3D 소스.** `Model`(기본값)은 평면도로 깔끔한 벽, 바닥, 가구를 만듭니다. `Scan`은 원본 LiDAR 형상 `public/scan/home-shape.glb`(텍스처 없음)를 보여 줍니다. `Photo`는 텍스처가 입혀진 스캔을 보여 주며, 이 파일은 소유자 컴퓨터의 `local/`에만 있습니다: git에서 무시되고, 개발 서버만 제공하며, `dist/`에 절대 빌드되지 않습니다(C-05).
- **새 스캔으로 다시 만들기** (OBJ + MTL + JPG):

  ```bash
  node tools/scan-to-glb.mjs <scan.obj>       # public/scan/home-shape.glb와 local/scan/home-textured.glb
  uv run --with numpy --with scipy --with matplotlib python -I tools/scan_to_plan.py <scan.obj> plan.json --debug plan.png
  ```

  `scan_to_plan.py`는 벽과 가구의 초안을 만듭니다. 레이아웃에 넣기 전에 `plan.png`와 대조해 손으로 고치십시오. 스캔 자체는 절대 이 저장소에 넣지 않습니다.


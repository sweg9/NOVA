# server

Everything that runs on AWS: one EC2 instance with k3s, and a Nitro Enclave on the same instance. The server keeps no records; the hub at home does.

```text
server/
├── api/                 # `nova server`: FastAPI on k3s
│   ├── main.py          # the app, sign-in limit, health check
│   ├── routes/          # every route of the API spec, relayed to the hub (503 while it is offline)
│   ├── hub_gateway.py   # the hub's one WebSocket
│   ├── enclave_link.py  # the hub's requests to the enclave over vsock (TCP in development)
│   ├── store.py         # sealed photos to S3, as they are
│   ├── live.py          # live events to the Dashboard
│   ├── openapi/         # backend-server.yaml: the API contract; dashboard-proposed.yaml: routes asked for
│   └── Dockerfile       # the server image (build from the repo root)
├── enclave/             # `nova enclave`: the program inside the Nitro Enclave
│   ├── main.py          # init over vsock with the settings and temporary AWS credentials
│   ├── unseal.py        # opens a sealed photo with the key KMS releases to the attested image
│   ├── handlers.py      # one answer per request, from ai_engine (training/)
│   └── policy.py        # the autonomy policy: act, ask or suggest by risk (FR-06)
├── dashboard/           # the resident's Dashboard (Vite, React, TypeScript), its own image
└── deploy/              # k3s manifests, the enclave image, the AWS test and the dev instance
```

| Part | Runs as | Does |
|---|---|---|
| `api` | A pod on k3s | Relays the Dashboard's calls to the hub and the hub's requests to the enclave, puts sealed photos in S3, monitoring (Grafana, Loki). No database |
| `enclave` | A Nitro Enclave on the same instance, reached only over vsock | Opens the sealed photos, runs the models (YOLO11n, Linker, MobileNet, people detector, planner) and the autonomy policy. Only answers leave |
| `dashboard` | A pod on k3s beside the API | The resident's web app; the ingress sends `/` to it and `/api` to the API |

The API spec in `api/openapi/backend-server.yaml` is the contract with the Dashboard: a test checks that the routes match it, and `npm run api:sync` in `dashboard/` copies it there. Deployment: [deploy/README.md](deploy/README.md).

## Sealed photos

The architecture of 2026-11-25: **Hub: Reader → Encryption → (HTTPS) → server → (vsock) → Enclave: Decryption → ML Engine → Policy.** No photo leaves the home unsealed, and only the attested enclave opens one (C-05; wiki: [Hub messages > Sealed photos](https://sweg9.github.io/docs/api/hub-messages#sealed-photos)). The server and S3 see only ciphertext.

| Step | Where | What |
|---|---|---|
| 1. A new data key | `hub/seal.py` `KmsDataKeys` | KMS `GenerateDataKey` (AES_256) with `kms_key_id` from `settings/hub.yaml`: the plain key, and the same key encrypted by KMS |
| 2. Encryption | `hub/seal.py` `seal()` | AES-256-GCM, a random 96-bit nonce, and associated data `nova-seal-v1\|photo_id\|WxH` (`common/sealing.py`), so a photo moved to another id or size does not open. The plain key is dropped |
| 3. Sent | `Sealed` in `common/messages.py` | `photo_id`, `key` (KMS-encrypted), `nonce`, `data`, `w`, `h`, base64. The server passes it on over vsock and puts it in S3 as it is |
| 4. The key, only for this enclave | `server/enclave/unseal.py` `KmstoolKeys` | KMS Decrypt with the enclave's attestation document, through AWS's `kmstool_enclave_cli` and the parent's vsock proxy. The key policy allows it only for the published image (PCRs) |
| 5. Decryption | `server/enclave/unseal.py` `unseal()`, `opener()` | AES-256-GCM checks the tag and the associated data, then the JPEG becomes the frame `server/enclave/handlers.py` gives the ML Engine. Only answers leave (A-07) |

**Built and tested** (`tests/contract/test_sealing.py`, with a fake KMS that releases keys only to the "attested" enclave): the round trip from the hub to the enclave; only ciphertext in the message; a new key and nonce per photo; a changed, moved or resized photo does not open; another key or another enclave image cannot open it; the size must match the opened photo; no `kms_key_id` means no photo leaves the home.

**Ran on real AWS on 2026-11-26** (`server/deploy/aws-test/`): `KmsDataKeys` sealed a laptop camera photo with a real KMS key, and `KmstoolKeys` opened it only inside a Nitro Enclave whose PCR0 the key policy names. The steps, as done there:

1. **KMS key.** Create a symmetric key; put its id or alias in `settings/hub.yaml` as `kms_key_id`. Its key policy lets the hub's IAM user call `GenerateDataKey` only, and allows `Decrypt` only with the condition `kms:RecipientAttestation:ImageSha384` (PCR0) of the published enclave image. Put the policy in [`deploy/README.md`](deploy/README.md); it changes with every new enclave image.
2. **The hub's AWS credentials.** An IAM user (or role) for the hub at home with `kms:GenerateDataKey` on that key only, from the environment, never committed (C-10).
3. **The Reader** (`hub/camera.py`): built. One photo, at most `photo_max_side` px, JPEG, `photo_id` from `new_id("ph")`, sealed with `data_keys(settings)`; on `SealError` the step goes on the safe side and nothing is sent.
4. **The enclave image.** The program is built (`server/enclave/main.py`: the server sends the instance role's temporary credentials in `init`, and `build_handlers` makes `KmstoolKeys` from `kms_region`, `kms_proxy_port` and `kmstool_timeout_s` of `settings/enclave.yaml`). The image is `server/deploy/enclave/Dockerfile` (`kmstool_enclave_cli` at `/app/kmstool_enclave_cli`, ai-engine, CPU-only torch to stay under 2 GiB), built with `nitro-cli build-enclave`; `vsock-proxy` for KMS runs on the parent (from systemd in the test, the `ml-engine` pod in the full path).
5. **A test on AWS:** seal on a laptop with the real key, open in the enclave: done 2026-11-26. Still to record: that the parent instance's own `aws kms decrypt` of a sealed key is refused (the key policy allows Decrypt only with the attestation).

### Security notes

> **Notice.** Sealing ran once on real AWS KMS and a real Nitro Enclave (2026-11-26, `server/deploy/aws-test/`), in a test that left out TLS, so the sealed photo crossed plain HTTP. The photo stayed sealed, but the hub token and the session did not. Keep TLS on for real photos (full path: `server/deploy/README.md`).

What sealing protects, and what it does not:

| | |
|---|---|
| **Protected** | The photo's content from the server, the EC2 instance, S3, the network and anyone with the AWS account but not the enclave image: they see only ciphertext, and KMS opens the data key only for the attested image (C-05) |
| **Protected** | Swapping or moving: a sealed photo opens only under its own `photo_id` and size (GCM associated data), and a changed byte makes it fail |
| **Not protected** | The hub itself: it holds the photo before sealing. A hub laptop that is taken over sees what the camera sees. Keep it updated and on the home network only |
| **Not protected** | Metadata: the server sees `photo_id`, the size, when a photo is sent and which step asked for it. Logs refer to a photo only by `photo_id` (L-07) |
| **Not protected** | The plain data key in the hub's memory: Python cannot wipe it; `seal()` drops it at once |

Rules for everyone who works on this:

- **Never commit credentials** (C-10): AWS keys, `HUB_TOKEN`, `APP_PASSWORD_HASH`, a KMS key's policy with account ids. They come from the environment or Kubernetes Secrets only. `kms_key_id` in `settings/hub.yaml` is an id, not a secret.
- **Never log or print** a `Sealed` message's `key`, `nonce` or `data`, a plain data key, or an opened photo. Log `photo_id` only.
- **Never open sealed photos outside the enclave**, and never for training (C-05, decision of 2026-11-24). There is no "debug" path that unseals on the server or a laptop, and none should be added.
- **Never reuse a data key or a nonce.** `seal()` asks KMS for a new key per photo; keep it that way.
- **The KMS key policy pins the enclave image** (`kms:RecipientAttestation:ImageSha384`, PCR0). A new enclave image changes it: update the policy with the image, never widen it to "any image".
- **A change to the format** (`common/sealing.py`) changes `FORMAT` (`nova-seal-v1`), so an old enclave refuses new photos instead of misreading them.

**For the team to decide:** whether the hub calls KMS for every photo (now, as the wiki says; the architecture figure has no Hub → KMS arrow yet) or seals with a KMS asymmetric public key fetched once, so the hub needs no AWS credentials at home.

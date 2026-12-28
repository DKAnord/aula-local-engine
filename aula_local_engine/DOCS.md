# Aula Local Engine (skole-parser)

Lokal analyse-motor til **Aula Smart (HACS)** - ingen sky, ingen API-nøgler, ingen månedlige omkostninger.

## Tilslutning fra Aula Smart

- **Home Assistant OS (Add-on):** **Aula Smart** opdager normalt add-on'et automatisk på `http://77e7bd71-aula-local-engine:8787` (eller `http://local-aula-local-engine:8787` ved lokal `/addons/local`-installation). Hvis automatisk opdagelse ikke finder motoren, kopiér værtsnavnet fra **Info -> Værtsnavn** (Hostname) og brug `http://<værtsnavn>:8787`.
- **Docker / Home Assistant Container:**
  - **Delt Docker Compose-netværk (`networks:`, anbefalet):** Tilslut Home Assistant og `aula-local-engine` til samme Docker-netværk og brug `http://aula-local-engine:8787` (ingen port-eksponering på værten nødvendig).
  - **Host-netværk (`network_mode: host` på Home Assistant):** Bind kun til loopback (`127.0.0.1:8787:8787`) og brug `http://127.0.0.1:8787`.
  - **Sikkerhed:** Eksponér aldrig port `8787` til et utroværdigt LAN eller internettet, da API'et er lokalt og uden autentificering.

## Konfiguration

| Indstilling | Standard | Beskrivelse |
| --- | --- | --- |
| `enable_ocr` | `true` | Aktivér lokal dansk OCR (`tesseract-ocr-dan`) til billedbilag og scannede PDF-sedler. Slå fra på meget små Raspberry Pi'er hvis du kun bruger ugeplaner/tekst-PDF. |
| `enable_onnx_gate` | `true` | Lokal CPU ONNX-gate (`SkoleGateV7` / `skole-gate-da`) oven på `skole-parser` til støjfiltrering og recall-rescue (matcher Taskeros Layer 2-standard). Model-filen fra [`skole-gate-v7` release](https://github.com/taskero-dk/skole-parser/releases/tag/skole-gate-v7) er indbygget og SHA-256-verificeret i GHCR-images (`amd64`/`aarch64`). Kan valgfrit overstyres via `/addon_configs/<slug>/skole-gate-da-fp16.onnx` (mounted read-only som `/config/` i containeren; også understøttet i `/config/models/` og `/data/models/`). Sæt til `false` på meget små Raspberry Pi'er hvis du vil spare RAM. |
| `ocr_max_concurrency` | `1` | Maksimalt antal samtidige OCR-jobs (1 anbefales for lavt RAM-forbrug). |
| `log_level` | `info` | `info` logger kun statistik og svartider (aldrig rå tekst eller persondata). |

Ved standalone Docker-drift på et separat host kan du desuden sætte miljøvariablen `ENGINE_API_TOKEN` for at kræve `Authorization: Bearer <token>` på alle `POST /v1/*`-kald (`GET /health` forbliver uautentificeret til healthcheck).

## Endpoints (internt netværk)

- `GET /health`
- `POST /v1/reconcile`
- `POST /v1/parse/text`
- `POST /v1/parse/document`

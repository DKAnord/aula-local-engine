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
| `enable_onnx_gate` | `false` | Avanceret, valgfri lokal CPU ONNX-gate (`skole-gate-da`) oven på `skole-parser` til ekstra støjfiltrering og recall-rescue. Kræver at model-filen fra [`skole-gate-v7` release](https://github.com/taskero-dk/skole-parser/releases/tag/skole-gate-v7) er indbygget eller placeret i `/data/models/skole-gate-da-fp16.onnx` (eller `/data/models/skole-gate-v7-fp16.onnx`; `vocab.txt` og SHA-256-verifikation i `model_meta.json` læses automatisk fra `/app/models`). |
| `ocr_max_concurrency` | `1` | Maksimalt antal samtidige OCR-jobs (1 anbefales for lavt RAM-forbrug). |
| `log_level` | `info` | `info` logger kun statistik og svartider (aldrig rå tekst eller persondata). |

## Endpoints (internt netværk)

- `GET /health`
- `POST /v1/reconcile`
- `POST /v1/parse/text`
- `POST /v1/parse/document`

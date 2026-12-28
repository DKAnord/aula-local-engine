# Aula Local Engine (Add-on / Docker)

**100 % lokal dansk skole- og Aula-analysemotor til Home Assistant - helt uden cloud-AI, API-nøgler eller tung lokal LLM (~105 MB RSS / ~23 MB V8-heap før OCR/ONNX, `< 50 ms`).**

### Sådan hænger delene sammen
```text
[1. Denne Add-on / Docker]  ──▶  [2. HACS: aula-smart-ha]  ──▶  [3. Home Assistant]
   Kører analysen lokalt          Giver HA en lokal ai_task       • Brug i PHome Aula / egne automationer
   (indbygget skole-parser)       (og valgfri kort/lister)        • Eller med vores egne lister & kort
```
*Du skal kun installere **1 + 2**. Selve reglen/sproghjernen ([`taskero-dk/skole-parser`](https://github.com/taskero-dk/skole-parser), MIT) er allerede bygget ind i denne Add-on og skal ikke installeres særskilt.*

## Funktioner

- **Nul cloud-AI og nul API-kald:** Deterministisk udtrækning af huskelister, forældreopgaver, ture, betalinger, svarfrister og skemaændringer på under 50 ms.
- **Lokalt PDF-tekstlag (`unpdf`):** Læser tekst-PDF-bilag direkte uden OCR eller cloud-AI.
- **Lokal dansk OCR (`tesseract-ocr-dan`):** Valgfri lokal OCR på billeder og scannede PDF'er til skolesedler og bilagsbilleder (konfigurerbar samtidighed, standard `1`).
- **Indbygget lokal ONNX-gate (`SkoleGateV7`):** Aktiv som standard (`ENABLE_ONNX_GATE: "true"`) oven på `skole-parser` med SHA-256-verificeret CPU-klassifikator (`onnxruntime-node`, WordPiece-tokenizer) for fuld paritet med Taskero. Sæt `false` på meget små enheder ved behov.
- **Logning uden persondata:** Ved `log_level: info` logges aldrig børnenavne eller tekster - kun antal punkter og millisekunder.

## Installation i Home Assistant OS

[![Tilføj Add-on Repository i Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FDKAnord%2Faula-local-engine)

1. Klik på knappen ovenfor (eller tilføj `https://github.com/DKAnord/aula-local-engine` under **Indstillinger -> Apps/Add-ons -> Add-on Store -> ⋮ -> Repositories**).
2. Installer **Aula Local Engine (skole-parser)** og klik **Start**.
3. Installer HACS-integrationen [`DKAnord/aula-smart-ha`](https://github.com/DKAnord/aula-smart-ha) og tilføj den i Home Assistant. Den finder automatisk motoren i Home Assistant OS (`http://77e7bd71-aula-local-engine:8787` eller `http://local-aula-local-engine:8787`):
   - **Vil du kun bruge motoren i en anden integration (fx PHome Aula) eller i egne automationer?** Lad børnefeltet stå tomt - så oprettes kun `ai_task.aula_smart_local_lokal_skole_parser` + `motorstatus` (0 ekstra Aula-kald).
   - **Vil du også have egne huskelister, `todo.*`, `calendar.*` og kort?** Vælg dine `scaarup/aula`-børnesensorer i opsætningen.
   *(Hvis du skal indtaste adressen manuelt, findes den under **Add-on -> Info -> Værtsnavn** som `http://<værtsnavn>:8787`.)*

## Installation i Docker (Home Assistant Container)

Se også [`docker-compose.example.yml`](docker-compose.example.yml) for et fuldt eksempel inkl. `healthcheck`.

```yaml
services:
  aula-local-engine:
    image: ghcr.io/dkanord/aula-local-engine-amd64:latest # eller -aarch64
    container_name: aula-local-engine
    restart: unless-stopped
    environment:
      ENABLE_OCR: "true"
      ENABLE_ONNX_GATE: "true"
      OCR_MAX_CONCURRENCY: "1"
      LOG_LEVEL: "info"
    # Kun nødvendig hvis Home Assistant kører med network_mode: host:
    ports:
      - "127.0.0.1:8787:8787"
    # Eller brug et delt Docker-netværk sammen med Home Assistant:
    # networks:
    #   - homeassistant
```

I **Aula Smart**-opsætningen i Home Assistant Container bruger du:
- **Delt Docker Compose-netværk (`networks:`, anbefalet):** `http://aula-local-engine:8787`, når Home Assistant og `aula-local-engine` er på samme Docker-netværk.
- **Host-netværk (`network_mode: host` på Home Assistant):** `http://127.0.0.1:8787` med loopback-bindingen `127.0.0.1:8787:8787` på samme vært.

> **Sikkerhed:** Eksponer aldrig port `8787` til et usikkert/åbent netværk eller internettet (lokalt API uden autentificering som standard; valgfri `ENGINE_API_TOKEN` findes til separat Docker-drift). Indstillinger som `ENABLE_ONNX_GATE` (standard `true`, sæt `false` for kun heuristik) er dokumenteret i [`aula_local_engine/DOCS.md`](aula_local_engine/DOCS.md).

## Hurtig standalone-test (uden Home Assistant)

```bash
docker run --rm -p 127.0.0.1:8787:8787 ghcr.io/dkanord/aula-local-engine-amd64:latest

curl -fsS -X POST http://127.0.0.1:8787/v1/parse/text \
  -H 'content-type: application/json' \
  -d '{"today":"2026-12-01","child":"Alma","text":"Husk svømmetøj onsdag d. 2/12. Indbetal 50 kr på MobilePay Box 1234AB senest torsdag 3/12."}'
# -> {"ok":true,"husk":[{"date":"2026-12-02","type":"husk","title":"Husk svømmetøj",...}],"parentTasks":[{"deadline":"2026-12-03","type":"betaling","amountDkk":50,"mobilePayBox":"1234AB",...}],...}
```

## Vedligeholdelse og automatisk synk af `skole-parser`

Al kerne-logik til dansk sprog-, dato-, støj- og skema-reconciler vedligeholdes i [`taskero-dk/skole-parser`](https://github.com/taskero-dk/skole-parser), mens denne tjeneste kun tilføjer et par små Home Assistant-efterfiltre (`isRetrospectivePraiseOnly` og `refineAudienceStream` i `aula_local_engine/src/pipeline-helpers.ts`). GitHub Actions-workflowet [`.github/workflows/sync-skole-parser.yml`](.github/workflows/sync-skole-parser.yml) tjekker dagligt (samt ved manuel kørsel) efter nye releases, verificerer SHA-256-summen (via `.sha256`-fil eller GitHub Release asset-digest), kører kontrakttests og åbner en PR til ny Add-on-udgivelse.

## Lokal udvikling og test

```bash
make check
```

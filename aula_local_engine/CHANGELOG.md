# Changelog

## Unreleased
- **Upload-, validerings- & ONNX-rettelser (`AE-01`, `AE-02`, `AE-03`):** Lineær Base64-regex uden V8 stack overflow ved 10 MiB dokumentuploads, felt- og længdevalidering på `child.timetableLessons` (`date`, `subject`, `start`, `end`, `note`), samt `onnxApplied: false` når en hel inferens-batch returnerer `null`.
- **Parser-sync:** Synket til `skole-parser` `v0.3.9` (`SP-01`..`SP-08`).

## 0.1.5
- **Indbygget `SkoleGateV7` ONNX-gate som standard:** GHCR-images (`amd64` og `aarch64`) indbygger nu den SHA-256-verificerede `skole-gate-v7-fp16.onnx`-model (`taskero-dk/skole-parser` `skole-gate-v7`) direkte ved byg, og `enable_onnx_gate` / `ENABLE_ONNX_GATE` er som standard `true` for fuld Layer 2-paritet med Taskero/`skole-parser` (valgfri override via `/addon_configs/<slug>/` eller `/data/models/`; sæt til `false` på meget små Raspberry Pi'er ved behov).

## 0.1.4
- **Dokumentanalyse & cache:** Normalisering af parameteriserede MIME-typer (`; charset=...`), magic-byte-sniffing (`application/octet-stream`), HTML-dokumentudtræk, samt begrænset SHA-256 LRU-cache (64 poster / 2 MB / 30 min. TTL) og nul-PII-tællere (`metrics`) på `GET /health`.
- **Sikkerhed & robusthed (DoS/CSRF/auth):** Billedheader-validering mod dekomprimeringsbomber (PNG/JPEG/WebP/BMP `<= 8192px` / `25 MP`, TIFF max 4 sider, cyklus- og BigTIFF-afvisning), `200.000`-tegns loft på udtrukket PDF-tekst, per-felt og array-grænser på `/v1/*` (inkl. påkrævet `weekKey`), streng dato- og cache-nøglevalidering, afvisning af `Origin` (`403`) og ikke-JSON `Content-Type` (`415`) mod browser-CSRF, valgfri `ENGINE_API_TOKEN` Bearer-autentificering til ekstern Docker-drift, samt HTTP timeouts (`headersTimeout`/`requestTimeout`/`keepAliveTimeout`).
- **HAOS ONNX-gate & driftsrens:** Read-only `addon_config`-mapping (`/addon_configs/<slug>/skole-gate-da-fp16.onnx` -> `/config/`), oprydning af efterladte `/tmp/aula-*-ocr-*`-mapper ved opstart, asynkron fil-/SHA-256-verifikation i `onnx-gate.ts`, samt allowlistede `onnxGate.error`-fejlkoder (`model_missing`, `model_sha256_mismatch`, `init_failed`, `inference_failed`) i stedet for rå fejltekster.

## 0.1.3
- Synket til `skole-parser` `v0.3.8` (inkl. `v0.3.7` daterede temadage & praktisk tøj-forberedelse, plus tømningsfrister for glemt tøj, aftenåbning i SFO og halvdagsture der bevarer morgen-idræt).

## 0.1.2
- Synket til `skole-parser` `v0.3.6` (dansk helligdags- og juleferiekalender der undertrykker skabelon-udstyrspåmindelser på helligdage/fridage, selvstændige danske afleveringsregler med ONNX hard-anchor, samt udvidede recap-/støjfiltre).
- Tilføjet `"smukt"`/`"smuk"` til efterfilteret `isRetrospectivePraiseOnly` i `pipeline-helpers.ts` for at undgå falske punkter fra retrospektive Lucia-/klasseopslag.

## 0.1.1
- Synket til `skole-parser` `v0.3.4` (med slank `package-lock.json` uden nested dev-afhængigheder) samt robust SHA-256-verifikation i sync-workflowet.
- Sikkerheds- og stabilitetshærdning: prototype-pollution-beskyttelse (`Object.create(null)` + streng dato-/nøglevalidering), per-barn `enabledGearRules`-isolation, raceløs `Semaphore`-overdragelse omkring `unpdf`/OCR, `-scale-to 2400` på `pdftoppm`, sanitering af midlertidige `/tmp`-stier og HTTP `400`/`500`-fejl, samt dynamisk `ENGINE_VERSION` fra `package.json`.
- ONNX-gate-forbedringer: brug råt `(quote || title)`-input, spring `source: "photo"` og OCR-noter over, kør beskeder som `source: "prose"` uden `Ugebrev`-støj i `subjectHint`, og tilføj pre-triage for korte tekster, madplaner og gamle opslag (>21 dage).
- Container- og dokumentationsforbedringer: OCI-image-labels på GHCR (`amd64`/`aarch64`), `.dockerignore`, `setpriv --no-new-privs`, `chmod a+rx /data/models`, standalone `docker run`/`curl`-eksempel i `README.md` og direkte `skole-gate-v7`-link i `DOCS.md`.

## 0.1.0
- Første version af Aula Local Engine med `skole-parser`, `reconcileFamilyAulaPlan`, lokal PDF-tekst (`unpdf`), lokal dansk OCR (`tesseract-ocr-dan`), og valgfri CPU ONNX-gate (`skole-gate-da`).

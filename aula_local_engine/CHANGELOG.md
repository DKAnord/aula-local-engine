# Changelog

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

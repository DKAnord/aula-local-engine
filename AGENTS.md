# Repository Guide (`aula-local-engine`)

MIT-licensed, 100% local Node 22 Home Assistant Add-on / Docker HTTP engine wrapping vendored MIT `skole-parser` (`aula_local_engine/vendor/skole-parser`), PDF text extraction (`unpdf`), optional Danish Tesseract OCR, and a local CPU ONNX gate (`SkoleGateV7`, enabled by default via `enable_onnx_gate: true`).

## Architecture & Entry Points
- Add-on / app root: `aula_local_engine/` (`config.yaml`, `Dockerfile`, `package.json`, `src/`, `test/`, `vendor/skole-parser/`).
- CI & upstream sync: `.github/workflows/ci.yml` and `.github/workflows/sync-skole-parser.yml`.
- Root `Makefile` delegates `check`, `build`, `test`, and `typecheck` into `aula_local_engine/`.

## Hard Invariants
- Keep analysis 100% local: zero cloud AI calls and zero external API keys.
- Never log personal data (child names or raw message text) at `info` level — log counts and timings only.
- Keep versions strictly identical across `aula_local_engine/config.yaml`, `aula_local_engine/package.json`, and `ARG ENGINE_VERSION` in `aula_local_engine/Dockerfile`.
- Keep zero commercial links, pricing, or app store promos — neutral MIT attribution to `taskero-dk/skole-parser` only.
- Do not diverge `aula_local_engine/vendor/skole-parser/` ad-hoc from upstream `taskero-dk/skole-parser`.
- Never commit private LAN/tailnet IP addresses, local filesystem paths, tokens, real child/school names, or notification webhook URLs.
- Never create or push release tags unless explicitly requested.

## Verification & Cloud Setup
- Cloud/CI dependencies (Node 22):
  ```sh
  cd aula_local_engine && npm ci --no-audit --no-fund
  ```
- Typecheck & tests:
  ```sh
  make check
  ```
- Build check:
  ```sh
  make build
  ```

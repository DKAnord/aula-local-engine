#!/usr/bin/env bash
set -euo pipefail

OPTIONS_FILE="/data/options.json"
if [ -f "$OPTIONS_FILE" ]; then
  export ENABLE_OCR="$(jq -r 'if .enable_ocr == null then true else .enable_ocr end' "$OPTIONS_FILE")"
  export ENABLE_ONNX_GATE="$(jq -r 'if .enable_onnx_gate == null then false else .enable_onnx_gate end' "$OPTIONS_FILE")"
  export OCR_MAX_CONCURRENCY="$(jq -r 'if .ocr_max_concurrency == null then 1 else .ocr_max_concurrency end' "$OPTIONS_FILE")"
  export LOG_LEVEL="$(jq -r 'if .log_level == null then "info" else .log_level end' "$OPTIONS_FILE")"
fi

rm -rf /tmp/aula-pdf-ocr-* /tmp/aula-img-ocr-* 2>/dev/null || true

export MODELS_DIR="${MODELS_DIR:-/app/models}"
if [ -z "${MODEL_FILE_PATH:-}" ]; then
  for candidate in \
    "/config/skole-gate-da-fp16.onnx" \
    "/config/models/skole-gate-da-fp16.onnx" \
    "/config/skole-gate-v7-fp16.onnx" \
    "/config/models/skole-gate-v7-fp16.onnx" \
    "/data/models/skole-gate-da-fp16.onnx" \
    "/data/models/skole-gate-v7-fp16.onnx"; do
    if [ -f "$candidate" ]; then
      export MODEL_FILE_PATH="$candidate"
      break
    fi
  done
fi

if [ "$(id -u)" -eq 0 ]; then
  if [ -d "/data/models" ]; then
    chmod a+rx /data/models 2>/dev/null || true
  fi
  if [ -n "${MODEL_FILE_PATH:-}" ] && [[ "$MODEL_FILE_PATH" == /data/* ]] && [ -f "$MODEL_FILE_PATH" ]; then
    chmod a+r "$MODEL_FILE_PATH" 2>/dev/null || true
  fi
  exec setpriv --reuid=node --regid=node --clear-groups --no-new-privs node /app/dist/server.js
fi

exec node /app/dist/server.js

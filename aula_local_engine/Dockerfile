ARG BUILD_FROM=docker.io/library/node:22-bookworm-slim
FROM ${BUILD_FROM} AS builder

ARG TARGETARCH
WORKDIR /app

COPY package.json package-lock.json tsconfig.json ./
COPY vendor ./vendor

RUN npm ci --include=dev --no-audit --no-fund

COPY src ./src

RUN ./node_modules/.bin/tsc -p tsconfig.json \
    && npm prune --omit=dev \
    && rm -rf /root/.npm src \
    && ORT_ARCH="$(case "${TARGETARCH:-$(uname -m)}" in arm64|aarch64) echo arm64 ;; *) echo x64 ;; esac)" \
    && if [ -d /app/node_modules/onnxruntime-node/bin/napi-v6 ]; then \
         find /app/node_modules/onnxruntime-node/bin/napi-v6 -mindepth 1 -maxdepth 1 ! -name linux -exec rm -rf {} + ; \
         find /app/node_modules/onnxruntime-node/bin/napi-v6/linux -mindepth 1 -maxdepth 1 ! -name "${ORT_ARCH}" -exec rm -rf {} + ; \
         find "/app/node_modules/onnxruntime-node/bin/napi-v6/linux/${ORT_ARCH}" -type f \( -name '*cuda*' -o -name '*tensorrt*' -o -name '*rocm*' -o -name '*dml*' -o -name '*openvino*' \) -delete ; \
       fi

FROM ${BUILD_FROM}

ARG ENGINE_VERSION=0.1.1
ARG SKOLE_GATE_MODEL_URL=""
ARG SKOLE_GATE_MODEL_SHA256=""

LABEL org.opencontainers.image.source="https://github.com/DKAnord/aula-local-engine" \
      org.opencontainers.image.description="100% local Danish Aula/school parser engine (skole-parser) for Home Assistant" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${ENGINE_VERSION}"

ENV NODE_ENV=production \
    PORT=8787 \
    MODELS_DIR=/app/models

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates \
      curl \
      jq \
      poppler-utils \
      tesseract-ocr \
      tesseract-ocr-dan \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/* /tmp/* /var/tmp/*

WORKDIR /app

COPY --from=builder /app/package.json ./
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/vendor/skole-parser/package.json ./vendor/skole-parser/package.json
COPY --from=builder /app/vendor/skole-parser/dist ./vendor/skole-parser/dist
COPY models ./models
COPY run.sh /run.sh
RUN chmod +x /run.sh

# Optionally bake verified skole-gate-da ONNX model at build time if URL is supplied
RUN if [ -n "${SKOLE_GATE_MODEL_URL}" ]; then \
      if [ -z "${SKOLE_GATE_MODEL_SHA256}" ]; then \
        echo "ERROR: SKOLE_GATE_MODEL_SHA256 is required when SKOLE_GATE_MODEL_URL is set" >&2; \
        exit 1; \
      fi; \
      curl -fsSL "${SKOLE_GATE_MODEL_URL}" -o /app/models/skole-gate-da-fp16.onnx && \
      echo "${SKOLE_GATE_MODEL_SHA256}  /app/models/skole-gate-da-fp16.onnx" | sha256sum -c - ; \
    fi \
    && chown -R node:node /app

# run.sh starts as root only to read HAOS /data/options.json (0600 root:root)
# and optional /data/models/, then drops privileges to node:node via setpriv.

EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT:-8787}/health" || exit 1

CMD ["/run.sh"]

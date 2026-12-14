# Security & Privacy Policy

- **Zero Outbound Calls at Runtime:** `aula-local-engine` performs all text parsing, PDF text extraction, Danish OCR, and optional ONNX inference strictly locally inside the container.
- **Zero-PII Logging:** At `log_level: info` (default), only counts, parser version, and latency in milliseconds are logged - never student names, school names, or raw text.
- **Least Privilege:** Runs strictly on the internal Home Assistant Supervisor / Docker network (`:8787`) with no host network, Docker socket, or Home Assistant API tokens required.

Report security issues privately via GitHub Security Advisories on `DKAnord/aula-local-engine`.

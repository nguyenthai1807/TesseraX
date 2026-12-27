# Security Policy — TesseraX

## 2-Layer JSON Malware Detection Firewall

Because industrial cutting-plan workflows ingest external `.json` pattern files from third-party CAD exports and partner factories, **TesseraX** enforces active two-layer payload inspection before any file reaches the CAD SVG renderer or the native `C++20` solver:

1. **Layer 1 — Browser Pre-Scan ([`frontend/src/services/securityScanner.ts`](./frontend/src/services/securityScanner.ts)):**
   - Runs synchronously in `< 3 ms` immediately on file selection or drag-and-drop.
   - Blocks and isolates malicious payloads before they enter React state, WebGL/SVG rendering, or network upload.
2. **Layer 2 — Server-Side FastAPI Guard ([`src/api.py`](./src/api.py)):**
   - Independently re-scans incoming API payloads (`_scan_payload_security`) to protect against direct HTTP/CLI requests bypassing the UI.
   - Rejects malicious payloads with HTTP `400` and structured code `SECURITY_BLOCKED`.

### Covered Threat Classes

| Code | Severity | Detection Scope |
| :--- | :---: | :--- |
| `PROTOTYPE_POLLUTION` | `CRITICAL` | Dangerous object keys (`__proto__`, `constructor`, `prototype`) |
| `XSS_SCRIPT_TAG` | `CRITICAL` | Embedded `<script>`, `<iframe>`, `<object>`, `<embed>`, `<svg onload=...>` |
| `XSS_EVENT_HANDLER` | `CRITICAL` | Inline DOM event handlers (`onerror=`, `onload=`, `javascript:` URIs) |
| `CMD_INJECTION` | `CRITICAL` | Shell metacharacters & command chaining (`; rm -rf`, `$(...)`, backticks, pipes) |
| `JS_EXECUTION_PAYLOAD` | `HIGH` | Dangerous execution primitives (`eval(`, `Function(`, `document.cookie`) |
| `PATH_TRAVERSAL` | `HIGH` | Directory traversal & local file probes (`../../etc/passwd`, `file://`) |
| `POLYGON_BOMB_DOS` | `HIGH` | Excessive file size, deep JSON nesting, or malformed vertex-count DoS bombs |

### Live Verification

Drag and drop [`DEMO_MALICIOUS_TEST.json`](./DEMO_MALICIOUS_TEST.json) into **[https://tessera-x-ht2q.vercel.app/](https://tessera-x-ht2q.vercel.app/)** to verify live detection and isolation without executing any harmful code.

## Reporting a Vulnerability

If you discover a security issue in TesseraX, please open a private security advisory on GitHub (`nguyenthai1807/TesseraX`) or contact team **UIT.CodongCanTinIU** directly before public disclosure.

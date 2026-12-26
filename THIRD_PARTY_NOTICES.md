# Third-Party Notices & License Scope

The **MIT License** in [`LICENSE`](./LICENSE) applies to all original source code, C++17 Exact-NFP engines (`src/marker_solver.cpp`, `src/nfp_sparrow.hpp`), multi-size cutting planner (`src/cutting_plan.py`), geometric verifiers (`src/checker.py`, `src/checker_final.py`), **TesseraX Web Studio** (`frontend/`), **TesseraX Desktop Launcher** (`desktop/`), **Tessy Assistant Component** (`tesserax-chatbot/`), benchmark summaries, and documentation authored by the TesseraX team.

## Build-Time & Runtime Dependencies

| Component | Usage | Upstream License | MIT Compatibility |
| :--- | :--- | :--- | :--- |
| **React 19 / React DOM** | Frontend UI framework (`frontend/`) | MIT License | Compatible |
| **Vite 6 & TypeScript 5** | Frontend build toolchain & static typing | MIT / Apache-2.0 | Compatible |
| **Tauri v2** | Cross-platform desktop shell (`frontend/src-tauri/`) | MIT / Apache-2.0 | Compatible |
| **PyWebView / Windows WebView2** | Standalone Windows desktop launcher (`desktop/`) | BSD-3-Clause / Microsoft WebView2 Redistributable | Compatible |
| **FastAPI / Uvicorn / Pydantic** | Local & cloud REST API server (`src/api.py`) | MIT / BSD-3-Clause | Compatible |
| **Clipper2** (`v1.5.4`) | Polygon clipping & offsetting (`engine/nfp_core/`) | Boost Software License 1.0 (BSL-1.0) | Compatible |
| **nlohmann/json** (`v3.11.3`) | C++ JSON serialization | MIT License | Compatible |
| **NumPy** | Python numerical utilities | BSD-3-Clause | Compatible |
| **Google OR-Tools** (`9.15`) | Cut-order planning, CP-SAT (`cutting-plan-solver/`) | Apache License 2.0 | Compatible |
| **Shapely** (`2.2`, bundles GEOS) | Independent geometric validation (`cutting-plan-solver/`) | BSD-3-Clause (GEOS: LGPL-2.1) | Compatible (used as an unmodified library) |
| **Open UI & Fragma UI** | Reference UI interaction & animation patterns | MIT License | Compatible |
| **Raleway** | Display typography | SIL Open Font License 1.1 | Compatible (fonts keep SIL OFL) |
| **Roboto** | Body typography | Apache License 2.0 | Compatible |

## Responsible AI & Data Compliance Notice

1. **AI Labelling & Limitation Disclosure**: The in-app assistant **Tessy** (`<tx-chat>`) is explicitly labelled as an AI assistant and displays a persistent notice reminding users that AI can make mistakes and cutting figures must be verified by an engineer before production.
2. **Privacy & On-Device Protection**: Personal identifiers (emails, phone numbers, tokens/keys) are redacted on-device (`frontend/src/chatbot/privacy.js`), and uploaded order/pattern files are checked locally without cross-tenant sharing.
3. **Fairness & Non-Bias**: Nesting and cutting plan optimisation rely strictly on exact 2D computational geometry (`0.01 mm` tolerance), with transparent multi-option comparison and no demographic or customer bias.
4. **Datasets**: Official competition problem inputs remain subject to the organizers' terms and are not redistributed for commercial sale.

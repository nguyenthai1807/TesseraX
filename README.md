<div align="center">

<a href="https://tessera-x-ht2q.vercel.app/">
  <img src="./frontend/public/tesserax_fabric_hero_dark.webp" alt="TesseraX — Industrial 2D Garment Nesting & Cutting Plan Engine" width="760" />
</a>

# TesseraX

### Industrial 2D Irregular Garment Nesting, Multi-Size Cutting Plan & 3D CNC Simulation Platform

[![Live Web App](https://img.shields.io/badge/Live%20Demo-tessera--x--ht2q.vercel.app-059669?style=for-the-badge&logo=vercel&logoColor=white)](https://tessera-x-ht2q.vercel.app/)
[![Final Util](https://img.shields.io/badge/Global%20Utilization-89.34%25-AD0303?style=for-the-badge)](#final-round-benchmarks-tesserax-sparrow-nfp-v2)
[![Stress Tests](https://img.shields.io/badge/Stress%20Tests-42%2F42%20PASS-0F766E?style=for-the-badge)](#final-round-benchmarks-tesserax-sparrow-nfp-v2)
[![API Tests](https://img.shields.io/badge/API%20Tests-15%2F15%20PASS-1D4ED8?style=for-the-badge)](#final-round-benchmarks-tesserax-sparrow-nfp-v2)

[![C++20 AVX2](https://img.shields.io/badge/Core-C%2B%2B20%20AVX2-00599C?style=flat-square&logo=cplusplus)](./cutting-plan-solver/)
[![Python FastAPI](https://img.shields.io/badge/API-FastAPI%20%2B%20OR--Tools-009688?style=flat-square&logo=fastapi&logoColor=white)](./src/api.py)
[![React 19](https://img.shields.io/badge/Web-React%2019%20%2B%20Vite-2563EB?style=flat-square&logo=react&logoColor=white)](./frontend/)
[![Tauri v2](https://img.shields.io/badge/Desktop-Rust%20%2F%20Tauri%20v2-EA580C?style=flat-square&logo=tauri&logoColor=white)](./desktop/)
[![Security](https://img.shields.io/badge/JSON%20Firewall-2--Layer%20Active-B45309?style=flat-square&logo=shield&logoColor=white)](./SECURITY.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-334155?style=flat-square)](./LICENSE)

<br />

**TesseraX** is an end-to-end industrial garment cutting optimization platform engineered for textile manufacturers. It solves multi-size cutting plans and 2D irregular marker making with **`TesseraX Sparrow-NFP v2`** (`C++20 AVX2` + `OR-Tools CP-SAT` + `Shapely`), verified to **`0.01 mm`** precision, paired with an interactive **3D multi-ply CNC cutting simulator**, **sequential batch queue**, **2-layer JSON malware detection firewall**, **Tessy AI assistant**, and both **Web** & **Windows Desktop (`Rust / Tauri v2`)** applications.

[Live Demo](https://tessera-x-ht2q.vercel.app/) &bull; [Key Innovations](#key-innovations) &bull; [Architecture](#system-architecture) &bull; [Benchmarks](#final-round-benchmarks-tesserax-sparrow-nfp-v2) &bull; [Quick Start](#quick-start) &bull; [Security](#security--responsible-ai) &bull; [Structure](#repository-structure) &bull; [License](#license)

</div>

---

## Live Deployment & Artifacts

| Resource | Link / Path | Description |
| :--- | :--- | :--- |
| **Live Web App (Production)** | **[https://tessera-x-ht2q.vercel.app/](https://tessera-x-ht2q.vercel.app/)** | Hosted on Vercel — full Cutting Plan Solver, CAD SVG 2D/3D Simulator, Queue & Tessy AI |
| **Windows Desktop Installer** | [`TesseraX-2.0.0-win-x64.exe`](./frontend/public/downloads/TesseraX-2.0.0-win-x64.exe) | Native `Rust / Tauri v2` Windows app — 100% offline local execution for factory cutting rooms |
| **JSON Malware Test Fixture** | [`DEMO_MALICIOUS_TEST.json`](./DEMO_MALICIOUS_TEST.json) | Safe synthetic payload to live-test the 2-layer JSON Malware Detection Firewall |
| **Algorithm Technical Report** | [`THUYET_MINH_THUAT_TOAN.md`](./cutting-plan-solver/THUYET_MINH_THUAT_TOAN.md) | Full mathematical formulation, Phase 3 benchmarks, and verification methodology |

---

## Key Innovations

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>01 &middot; Interactive 3D Multi-Ply CNC Cutting Simulator</h3>
      <p>Visualizes multi-ply fabric stacking, laser scanning, <code>0°/180°</code> grain-aligned placement, single-pass CNC blade cutting, and <code>0.01 mm</code> verification across <strong>3 interactive 360° camera views</strong> (<em>3D Overview</em>, <em>Ply Close-Up</em>, <em>Top-Down CAD</em>) so factory managers and non-technical stakeholders can inspect the exact cutting workflow.</p>
    </td>
    <td width="50%" valign="top">
      <h3>02 &middot; Sequential Multi-File JSON Batch Queue</h3>
      <p>Uploading orders one-by-one wastes operator time, while running multiple heavy solves concurrently splits CPU threads and degrades utilization. TesseraX introduces a <strong>Sequential FIFO Queue</strong>: drag-and-drop multiple JSON orders at once and execute each at <strong>100% dedicated CPU</strong> without losing nesting quality.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>03 &middot; 2-Layer JSON Malware Detection Firewall</h3>
      <p>Actively scans every uploaded JSON order in <strong>&lt; 3 ms</strong> across two independent layers — <strong>Browser Pre-Scan</strong> (<code>securityScanner.ts</code>) and <strong>FastAPI Server Guard</strong> (<code>_scan_payload_security</code>) — detecting and isolating 7 threat classes (<code>XSS</code>, <code>Prototype Pollution</code>, <code>Command Injection</code>, <code>Path Traversal</code>, <code>Polygon Bomb DoS</code>, <code>JS Payloads</code>, <code>Control Chars</code>) before data reaches CAD SVG or the C++ solver.</p>
    </td>
    <td width="50%" valign="top">
      <h3>04 &middot; Web App + Rust/Tauri v2 Desktop + Tessy AI</h3>
      <p>Deploy instantly via browser (<a href="https://tessera-x-ht2q.vercel.app/">Vercel</a>) for quick sharing and reviews, or run the native <strong>Windows Desktop App</strong> offline inside factory networks for strict pattern privacy and direct C++20 local execution — assisted 24/7 by <strong>Tessy AI</strong> with strict domain guardrails and human-in-the-loop verification notices.</p>
    </td>
  </tr>
</table>

---

## System Architecture

```mermaid
flowchart LR
    A["Order JSON(s)<br/>1 or Batch Upload"] --> B{"2-Layer JSON<br/>Malware Firewall"}
    B -- "Threat Detected" --> B1["SECURITY_BLOCKED<br/>Isolate & Report (&lt;3ms)"]
    B -- "Clean Payload" --> C["Sequential FIFO Queue<br/>100% CPU per Order"]
    C --> D["Layer 3 · Orchestrator<br/>OR-Tools CP-SAT<br/>Measure · Size Ratios · ≥3 Plans"]
    D --> E["Layer 4 · C++20 AVX2 Core<br/>TesseraX Sparrow-NFP v2<br/>Exact-NFP 8mm · 0°/180° · GLS"]
    E --> F{"2-Layer Independent<br/>Geometric Verifier<br/>C++ double + Shapely"}
    F -- "Invalid / Overlap" --> G["Solver Refusal<br/>INFEASIBLE / No Fake Plan"]
    F -- "0 Errors · ≥0.0025mm" --> H["Web &amp; Desktop CAD Studio<br/>2D CAD + 3D Multi-Ply CNC<br/>Manual Lock &amp; repack() + Tessy AI"]
```

<div align="center">
  <table>
    <tr>
      <td align="center"><img src="./frontend/public/illustrations/cutting-room.jpg" width="260" alt="3D Multi-Ply Cutting Room" /><br /><sub><b>3D Multi-Ply Cutting Simulation</b></sub></td>
      <td align="center"><img src="./frontend/public/illustrations/cad-nesting.jpg" width="260" alt="Exact-NFP CAD Nesting" /><br /><sub><b>Exact-NFP 0°/180° Marker Making</b></sub></td>
      <td align="center"><img src="./frontend/public/illustrations/bento-ecosystem.jpg" width="260" alt="Web and Desktop Ecosystem" /><br /><sub><b>Web &amp; Rust/Tauri v2 Desktop Ecosystem</b></sub></td>
    </tr>
  </table>
</div>

---

## Final Round Benchmarks (`TesseraX Sparrow-NFP v2`)

### 1. All 11 Final Orders — Deep Optimization (`300 s`, Free `0°/180°` Grain Mode)

| Dataset | Best Utilization | Status | Dataset | Best Utilization | Status |
| :--- | :---: | :---: | :--- | :---: | :---: |
| `dev3-105-pcs` | **95.15%** | ≥ 90% | `232161` | 88.74% | Valid |
| `Z80252` | **91.69%** | ≥ 90% | `PPJ-QJM-002-100CT` | 88.74% | Valid |
| `IN51` | **91.18%** | ≥ 90% | `V3207-BLUE` | 87.98% | Valid |
| `282626` | **91.11%** | ≥ 90% | `228` | 87.62% | Valid |
| `44720` | **90.81%** | ≥ 90% | `9968` | 85.91% | Valid |
| `54304` | 89.89% | Valid | **Global (11 Orders)** | **89.34%** | **5/11 ≥ 90%** |

- **Total Fabric Length:** **`6,824 m`** — saves **`-287 m`** compared to the initial `~7 s` baseline (`85.73%`, `+3.61` percentage points).
- **Zero-Defect Verification:** **`42 / 42` stress tests passed**, **`15 / 15` API contract tests passed**, minimum verified clearance **`≥ 0.0025 mm`** across both `C++ double (SAT)` and independent `Shapely` JSON re-verification.

### 2. Fair Head-to-Head Comparison (Qualifying Solver vs. Final Solver)

Evaluated on the **exact same 11 Final Orders** under identical hardware budgets (`45 s`, `4 threads`, mean of 3 seeds):

| Metric | Qualifying Solver (`solver.cpp`) | Final Solver (`Sparrow-NFP v2`) | Improvement |
| :--- | :---: | :---: | :---: |
| **Fair 45s Mean Utilization** | `83.69%` *(no 0°/180° rule)* | **`87.35%`** *(strict 0°/180°)* | **`+3.66` pp** |
| **Fabric Length Saved (45s)** | Baseline | **`-305 m` (`-4.19%`)** | **Significant Cost Reduction** |
| **Deep 300s Global Utilization** | — | **`89.34%`** (`5/11 ≥ 90%`) | **`+3.61` pp vs initial** |
| **Multi-Size Cutting Plan** | Single fixed sheet | **Full Order (`OR-Tools CP-SAT`)** | **Exact qty, 0 over/under** |
| **Geometric Verification** | `src/checker.py` (`float64`) | **2-Layer (`C++ SAT` + `Shapely`)** | **`42/42` Stress &middot; `0` Errors** |

<details>
<summary><b>View Qualifying Round Benchmarks (1,000 / 1,000 Verified Datasets · 000–999)</b></summary>

<br />

> **Methodology Note:** Qualifying round numbers (`81.52%` mean utilization on fixed `6000 × 1500 mm` sheets with free continuous rotation `[0, 2π)` and `g ≥ 1.0 mm` kerf) belong to a different problem formulation and should not be compared directly against the Final Round's `89.34%`.

| Dataset Range | Primary Engines | Valid | Total `n / n_upper` | % Ceiling | Mean Util | Avg Time |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **`000–250`** | `race9` (`v29x` + `n+1` core + NFP) | `251/251` | `4,753 / 5,638` | `84.30%` | `81.65%` | `19.8 s` |
| **`251–500`** | `v29x`, `v6.1`, `v10`, `Sparrow v7–v9`, `v11` | `250/250` | `4,737 / 5,662` | `83.66%` | `81.24%` | `23.9 s` |
| **`501–750`** | `v29`, `v15` (Exact-NFP Fast), `v12`, `v30` | `250/250` | `4,703 / 5,639` | `83.40%` | `80.96%` | **`8.4 s`** |
| **`751–999`** | `v28_strip`, `v29_substrip`, `v32`, `v35` | `249/249` | `4,726 / 5,569` | **`84.86%`** | **`82.22%`** | `12.0 s` |
| **`000–999` (All)** | **TesseraX Multi-Stage Hybrid** | **`1,000/1,000`** | **`18,919 / 22,508`** | **`84.05%`** | **`81.52%`** | **`16.0 s`** |

All 1,000 verified placement JSONs live in [`outputs/000_999/`](./outputs/000_999/) with unified metrics in [`results/results_000_999.csv`](./results/results_000_999.csv).

</details>

---

## Quick Start

### Option A — Try Instantly Online (Zero Setup)
Open **[https://tessera-x-ht2q.vercel.app/](https://tessera-x-ht2q.vercel.app/)**:
1. Pick any of the **11 Final Round** or **1,000 Qualifying** datasets, or drag-and-drop **multiple `.json` files** to test the Sequential Queue.
2. Watch the **3D Multi-Ply CNC Simulator** animate every step in real time.
3. Drag-and-drop [`DEMO_MALICIOUS_TEST.json`](./DEMO_MALICIOUS_TEST.json) to see the **2-Layer JSON Malware Detection Firewall** block and isolate 7 attack patterns in `< 3 ms`.

### Option B — Run Full-Stack Locally

```bash
# 1. Clone the repository
git clone https://github.com/nguyenthai1807/TesseraX.git
cd TesseraX

# 2. Install Python backend dependencies & launch FastAPI (port 8000)
pip install -r requirements.txt
python -m uvicorn api:app --app-dir src --host 127.0.0.1 --port 8000

# 3. In a second terminal, launch the React 19 + Vite frontend
cd frontend
npm install
npm run dev
```

### Option C — Build the C++20 AVX2 Core (`Sparrow-NFP v2`)

```bash
# Linux / macOS
bash cutting-plan-solver/build_linux.sh

# Windows (MinGW GCC 13+ / 15+)
g++ -O3 -std=c++20 -march=native -Wa,-muse-unaligned-vector-move -pthread \
    cutting-plan-solver/solver/core/nest.cpp -o cutting-plan-solver/solver/core/nest.exe
```

---

## Security & Responsible AI

- **2-Layer JSON Malware Detection:** Every uploaded JSON order is validated in both the browser ([`frontend/src/services/securityScanner.ts`](./frontend/src/services/securityScanner.ts)) and the FastAPI backend ([`src/api.py`](./src/api.py)) before parsing geometry or invoking native binaries. See [`SECURITY.md`](./SECURITY.md) for the full threat matrix.
- **No Unverified or Fabricated Plans:** When an order is geometrically infeasible or violates input constraints, the solver returns an explicit structured refusal (`INFEASIBLE` / `INVALID_INPUT`) rather than silently falling back to an invalid layout.
- **Tessy AI Guardrails:** Tessy is strictly scoped to garment cutting assistance, explicitly discloses its AI nature (*"Tessy là trợ lý AI và có thể mắc sai sót. Hãy kiểm tra lại sơ đồ trước khi cắt"*), and enforces session/data isolation.

---

## Repository Structure

```text
TesseraX/
├── api/
│   └── index.py                     # Vercel serverless FastAPI entrypoint
├── cutting-plan-solver/             # Final Round: TesseraX Sparrow-NFP v2 (C++20 AVX2 + OR-Tools CP-SAT + Shapely)
│   ├── solver/core/                 # nest.cpp, compiled Linux binary & solver modules
│   ├── THUYET_MINH_THUAT_TOAN.md    # Technical algorithm specification & proofs
│   └── BAO_CAO_GIAI_DOAN_3.md       # Phase 3 11-dataset benchmark report
├── frontend/                        # React 19 + TypeScript + Vite Web CAD & 3D CNC Simulator
│   ├── src/components/              # LiveNestingSimulator (3D), OrderInputPanel (Queue), RatioNestingPanel, Tessy
│   ├── src/services/                # apiClient.ts, securityScanner.ts (JSON Malware Firewall)
│   └── public/                      # Hero assets, 11 Final datasets, DEMO_MALICIOUS_TEST.json, Windows .exe
├── desktop/                         # Native Windows Desktop App (Rust / Tauri v2)
├── src/
│   ├── api.py                       # Production FastAPI backend + server-side JSON security firewall
│   ├── cutting_plan.py              # Cutting plan engine integration
│   └── checker.py                   # Independent IEEE-754 float64 geometric verifier
├── tesserax-chatbot/                # Tessy AI domain-guarded garment cutting assistant
├── engine/ & solver.cpp             # Qualifying round C++17 engines (preserved for reproducible comparison)
├── outputs/ & results/              # Verified solutions & benchmark CSVs (000–999 + Finals)
├── DEMO_MALICIOUS_TEST.json         # Synthetic malicious JSON fixture for live security demo
├── vercel.json & .vercelignore      # Production Vercel deployment configuration
├── SECURITY.md                      # 2-Layer JSON Security Firewall & disclosure policy
├── THIRD_PARTY_NOTICES.md           # Third-party open-source library licenses
└── LICENSE                          # MIT License
```

---

## Team

Built with precision by **UIT.CodongCanTinIU** — University of Information Technology, VNU-HCM.

| Full Name | Student ID (MSSV) |
| :--- | :---: |
| **Cao Nguyên Thái** | `26521830` |
| **Nguyễn Hoàng Vượng** | `26522290` |
| **Nguyễn Đức Tiến** | `26522011` |
| **Nguyễn Anh Quân** | `26521687` |

---

## References

1. Bennell, J. A., & Oliveira, J. F. (2008). *The geometry of nesting problems: A tutorial*. European Journal of Operational Research, 184(2), 397–415.
2. Elkeran, A. (2013). *A new approach for sheet nesting problem using guided cuckoo search and pairwise clustering*. European Journal of Operational Research, 231(3), 757–769.
3. Gardeyn, J., Vanden Berghe, G., & Wauters, T. (2025). *Decoupling geometry from optimization in 2D irregular cutting and packing problems (jagua-rs)*. KU Leuven, arXiv:2508.08341.
4. Gardeyn, J., Vanden Berghe, G., & Wauters, T. (2025). *Sparrow: An open-source heuristic to reboot 2D nesting research*. KU Leuven, arXiv:2509.13329.
5. Gomes, A. M., & Oliveira, J. F. (2006). *Solving irregular strip packing problems by hybridising simulated annealing and linear programming*. European Journal of Operational Research, 171(3), 811–829.
6. Leão, A. A. S., et al. (2020). *Irregular packing problems: A review of mathematical models*. European Journal of Operational Research, 282(3), 803–822.
7. Martínez-Sykora, A., et al. (2017). *Matheuristics for the irregular bin packing problem with free rotations*. European Journal of Operational Research, 258(2), 440–455.
8. Ngô Quốc Vinh, Phạm Thành Tâm, Phan Phước Tùng, & Nguyễn Quốc Chí (2023). *Thiết kế và phát triển máy cắt vải tự động*. Tạp chí Khoa học Đại học Cần Thơ, 59(4), 50–56.

---

## License

Released under the **[MIT License](./LICENSE)** by **UIT.CodongCanTinIU (2026)**. See [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) for third-party library licenses (Google OR-Tools Apache-2.0, Shapely BSD-3-Clause, Clipper2 BSL-1.0).

import json
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime
from typing import Any, Dict, List

SPREADSHEET_ID = "1bs14gK7WXo7sMk6mqXk0xgzyh0jrRfyH4u6chO__YUU"

DATASET_ORDER = [
    "228.json",
    "232161.json",
    "282626.json",
    "44720.json",
    "54304.json",
    "9968.json",
    "IN51.json",
    "PPJ-QJM-002-100CT.json",
    "V3207-BLUE.json",
    "Z80252.json",
    "dev3-105-pcs.json",
]

HEADERS = [
    "ID",
    "File dữ liệu",
    "Chế độ xoay",
    "Tổng SP (Đơn hàng)",
    "Số mảnh / bộ",
    "Sơ đồ / Bàn trải",
    "Tổng vải dùng (m)",
    "Vải lý thuyết 100% (m)",
    "Vải thừa (m)",
    "Hiệu suất (%)",
    "Khe nhỏ nhất (mm)",
    "Thời gian chạy (s)",
    "Hợp lệ",
    "Phương án Cutting Plan",
    "Solver Version",
    "Ghi chú",
]


def run_gsheets(args: List[str]) -> str:
    exe = shutil.which("gsheets") or "gsheets"
    cmd = [exe] + args
    res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=45)
    if res.returncode != 0:
        raise RuntimeError(f"gsheets failed ({' '.join(cmd)}):\n{res.stdout}\n{res.stderr}")
    return res.stdout


def get_sheets() -> Dict[str, int]:
    out = run_gsheets(["readonly", "list-sheets", SPREADSHEET_ID, "--json"])
    items = json.loads(out)
    if isinstance(items, dict):
        items = items.get("sheets", items.get("data", []))
    return {s["title"]: int(s.get("id", s.get("sheetId", 0))) for s in items}


def batch_ops(ops: List[Dict[str, Any]]) -> None:
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tf:
        json.dump(ops, tf, ensure_ascii=False)
        tmp = tf.name
    try:
        run_gsheets(["mutate", "batch", SPREADSHEET_ID, "-f", tmp])
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def init_sheet() -> None:
    sheets = get_sheets()
    # Rename Trang tính1 (id=0) to Dashboard if not already named Dashboard
    if "Dashboard" not in sheets:
        first_title = next((t for t, sid in sheets.items() if sid == 0), None)
        if first_title:
            run_gsheets(["mutate", "rename-sheet", SPREADSHEET_ID, "--sheet-id", "0", "--title", "Dashboard"])
        else:
            run_gsheets(["mutate", "add-sheet", SPREADSHEET_ID, "--title", "Dashboard"])
        sheets = get_sheets()

    for tab in ["Best_11_Datasets", "Run_History"]:
        if tab not in sheets:
            run_gsheets(["mutate", "add-sheet", SPREADSHEET_ID, "--title", tab])
    sheets = get_sheets()

    dash_rows = [
        ["IT HACKATHON 2026 (CHUNG KẾT) - THEO DÕI HIỆU SUẤT GIÁC SƠ ĐỒ & CUTTING PLAN", "", "", "", "", "", "", "", "", ""],
        ["", "", "", "", "", "", "", "", "", ""],
        ["1. TỔNG HỢP KẾT QUẢ TỐT NHẤT TRÊN 11 BỘ DỮ LIỆU", "", "", "", "", "", "", "", "", ""],
        ["Tổng số tập", "Đã chạy", "Hợp lệ (✅)", "Tổng vải dùng (m)", "Tổng vải 100% (m)", "Hiệu suất chung (%)", "Hiệu suất TB (%)", "Hiệu suất Min (%)", "Hiệu suất Max (%)", "Thời gian TB (s)"],
        [
            11,
            "=COUNT(Best_11_Datasets!J2:J12)",
            '=COUNTIF(Best_11_Datasets!M2:M12;"✅")',
            "=ROUND(SUM(Best_11_Datasets!G2:G12);2)",
            "=ROUND(SUM(Best_11_Datasets!H2:H12);2)",
            "=IF(D5=0;0;ROUND(E5/D5*100;2))",
            "=IFERROR(ROUND(AVERAGE(Best_11_Datasets!J2:J12);2);0)",
            "=IFERROR(ROUND(MIN(Best_11_Datasets!J2:J12);2);0)",
            "=IFERROR(ROUND(MAX(Best_11_Datasets!J2:J12);2);0)",
            "=IFERROR(ROUND(AVERAGE(Best_11_Datasets!L2:L12);2);0)",
        ],
        ["", "", "", "", "", "", "", "", "", ""],
        ["2. THỐNG KÊ LỊCH SỬ TẤT CẢ CÁC LẦN THỬ (Run_History)", "", "", "", "", "", "", "", "", ""],
        ["Tổng lượt test", "Lượt hợp lệ (✅)", "Hiệu suất cao nhất (%)", "Hiệu suất TB (%)", "Số lượt >= 90%", "Cập nhật gần nhất", "", "", "", ""],
        [
            "=COUNTA(Run_History!B2:B2000)",
            '=COUNTIF(Run_History!M2:M2000;"✅")',
            "=IFERROR(ROUND(MAX(Run_History!J2:J2000);2);0)",
            "=IFERROR(ROUND(AVERAGE(Run_History!J2:J2000);2);0)",
            '=COUNTIF(Run_History!J2:J2000;">=90")',
            datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "", "", "", "",
        ],
    ]

    seed_best = []
    for i, fn in enumerate(DATASET_ORDER):
        seed_best.append([i, fn, "", "", "", "", "", "", "", "", "", "", "", "", "", "Chưa chạy"])

    ops = [
        {"op": "write", "range": "Dashboard!A1", "data": dash_rows},
        {"op": "write", "range": "Best_11_Datasets!A1", "data": [HEADERS] + seed_best},
        {"op": "write", "range": "Run_History!A1", "data": [HEADERS]},
    ]
    batch_ops(ops)

    # Format headers & conditional colors (mirroring src/sync_sheet.py)
    dash_id = sheets["Dashboard"]
    best_id = sheets["Best_11_Datasets"]
    hist_id = sheets["Run_History"]

    for sid, nrows in [(best_id, 12), (hist_id, 200)]:
        run_gsheets([
            "mutate", "format", SPREADSHEET_ID,
            "--sheet-id", str(sid), "--start-row", "0", "--end-row", "1",
            "--start-col", "0", "--end-col", "16",
            "--bold", "--align", "CENTER", "--bg-color", "#1A73E8", "--fg-color", "#FFFFFF",
        ])
        run_gsheets([
            "mutate", "conditional-format", SPREADSHEET_ID,
            "--sheet-id", str(sid), "--start-row", "1", "--end-row", str(nrows),
            "--start-col", "9", "--end-col", "10",
            "--condition", "NUMBER_GREATER_THAN_EQ", "--value", "90", "--color", "#D9EAD3",
        ])
        run_gsheets([
            "mutate", "conditional-format", SPREADSHEET_ID,
            "--sheet-id", str(sid), "--start-row", "1", "--end-row", str(nrows),
            "--start-col", "9", "--end-col", "10",
            "--condition", "NUMBER_LESS", "--value", "85", "--color", "#F4CCCC",
        ])
        run_gsheets([
            "mutate", "autosize", SPREADSHEET_ID,
            "--sheet-id", str(sid), "--start-col", "0", "--end-col", "16",
        ])

    run_gsheets([
        "mutate", "format", SPREADSHEET_ID,
        "--sheet-id", str(dash_id), "--start-row", "0", "--end-row", "1",
        "--start-col", "0", "--end-col", "10",
        "--bold", "--bg-color", "#1A73E8", "--fg-color", "#FFFFFF",
    ])
    run_gsheets([
        "mutate", "format", SPREADSHEET_ID,
        "--sheet-id", str(dash_id), "--start-row", "3", "--end-row", "4",
        "--start-col", "0", "--end-col", "10",
        "--bold", "--align", "CENTER", "--bg-color", "#E8F0FE",
    ])
    run_gsheets([
        "mutate", "format", SPREADSHEET_ID,
        "--sheet-id", str(dash_id), "--start-row", "7", "--end-row", "8",
        "--start-col", "0", "--end-col", "6",
        "--bold", "--align", "CENTER", "--bg-color", "#E8F0FE",
    ])
    run_gsheets([
        "mutate", "autosize", SPREADSHEET_ID,
        "--sheet-id", str(dash_id), "--start-col", "0", "--end-col", "10",
    ])
    print(f"Initialized sheet {SPREADSHEET_ID} with Dashboard, Best_11_Datasets, and Run_History.")


MODE_TABS = {
    "ALL_ONE_WAY": "Best_11_ALL_ONE_WAY",
    "SET_ONE_WAY": "Best_11_SET_ONE_WAY",
}


def init_mode_tabs() -> None:
    sheets = get_sheets()
    ops: List[Dict[str, Any]] = []
    seed_rows = [[i, fn, "", "", "", "", "", "", "", "", "", "", "", "", "", "Chưa chạy"] for i, fn in enumerate(DATASET_ORDER)]
    for mode, tab in MODE_TABS.items():
        if tab not in sheets:
            run_gsheets(["mutate", "add-sheet", SPREADSHEET_ID, "--title", tab])
        ops.append({"op": "write", "range": f"{tab}!A1", "data": [HEADERS] + seed_rows})
    batch_ops(ops)
    sheets = get_sheets()
    for mode, tab in MODE_TABS.items():
        sid = sheets[tab]
        run_gsheets([
            "mutate", "format", SPREADSHEET_ID,
            "--sheet-id", str(sid), "--start-row", "0", "--end-row", "1",
            "--start-col", "0", "--end-col", "16",
            "--bold", "--align", "CENTER", "--bg-color", "#1A73E8", "--fg-color", "#FFFFFF",
        ])
        run_gsheets([
            "mutate", "conditional-format", SPREADSHEET_ID,
            "--sheet-id", str(sid), "--start-row", "1", "--end-row", "12",
            "--start-col", "9", "--end-col", "10",
            "--condition", "NUMBER_GREATER_THAN_EQ", "--value", "90", "--color", "#D9EAD3",
        ])
        run_gsheets([
            "mutate", "conditional-format", SPREADSHEET_ID,
            "--sheet-id", str(sid), "--start-row", "1", "--end-row", "12",
            "--start-col", "9", "--end-col", "10",
            "--condition", "NUMBER_LESS", "--value", "85", "--color", "#F4CCCC",
        ])
        run_gsheets([
            "mutate", "autosize", SPREADSHEET_ID,
            "--sheet-id", str(sid), "--start-col", "0", "--end-col", "16",
        ])
    print("Initialized separate tabs: Best_11_ALL_ONE_WAY and Best_11_SET_ONE_WAY.")


def read_values(range_str: str) -> List[List[Any]]:
    out = run_gsheets(["readonly", "read", SPREADSHEET_ID, range_str, "--json"])
    data = json.loads(out)
    if isinstance(data, dict):
        return data.get("values", [])
    return data if isinstance(data, list) else []


def log_summary(summary_path: str, note_extra: str = "") -> None:
    with open(summary_path, "r", encoding="utf-8") as f:
        s = json.load(f)

    fn = s["dataset_file"]
    ds_id = DATASET_ORDER.index(fn) if fn in DATASET_ORDER else 99
    mode = s["rotation_mode"]
    ver = s["solver_version"]
    tot_pcs = s["total_order_pcs"]
    pcs_per_set = s["pcs_per_set"]
    elapsed = s["total_elapsed_sec"]
    ts = datetime.now().strftime("%H:%M:%S")

    # Append all 3 plans to Run_History
    existing_hist = read_values("Run_History!A1:B2000")
    next_row = len(existing_hist) + 1
    hist_rows = []
    best_valid_plan = None

    for idx, pl in enumerate(s["plans"]):
        m = pl["metrics"]
        valid = bool(pl["valid"])
        eff = float(m["overall_efficiency_pct"])
        icon = "✅" if valid else "❌"
        marker_desc = f"{m['num_markers']} / {m['num_spreads']}"
        ratios_short = "; ".join(
            f"{sum(mp['ratio'].values())}b×{mp['plies']}l" for mp in pl.get("marker_plan", [])
        )
        note = f"[{ts}] {ratios_short}"
        if idx == s["best_plan_index"]:
            note = "BEST | " + note
        if note_extra:
            note += f" | {note_extra}"
        if not valid and pl.get("errors"):
            note += f" | ERR: {pl['errors'][0][:80]}"

        row = [
            ds_id,
            fn,
            mode,
            tot_pcs,
            pcs_per_set,
            marker_desc,
            round(float(m["total_fabric_m"]), 3),
            round(float(m["theoretical_100pct_fabric_m"]), 3),
            round(float(m["waste_fabric_m"]), 3),
            round(eff, 2),
            round(float(m.get("min_gap_mm", 0.0)), 4),
            round(float(elapsed), 2),
            icon,
            pl["plan_id"],
            ver,
            note,
        ]
        hist_rows.append(row)
        if valid and (best_valid_plan is None or eff > best_valid_plan[0]):
            best_valid_plan = (eff, row)

    ops = [{"op": "write", "range": f"Run_History!A{next_row}", "data": hist_rows}]
    ops.append({"op": "write", "range": "Dashboard!F9", "data": [[datetime.now().strftime("%Y-%m-%d %H:%M:%S")]]})

    # Update Best_11_Datasets if better efficiency, or tied rounded efficiency with less/equal fabric & faster time
    if fn in DATASET_ORDER and best_valid_plan is not None:
        target_row_num = DATASET_ORDER.index(fn) + 2
        cur_best_cells = read_values(f"Best_11_Datasets!G{target_row_num}:L{target_row_num}")
        cur_eff = -1.0
        cur_fab = 1e18
        cur_time = 1e18
        if cur_best_cells and cur_best_cells[0]:
            r0 = cur_best_cells[0]
            try:
                if len(r0) > 0:
                    cur_fab = float(str(r0[0]).replace(",", "."))
                if len(r0) > 3:
                    cur_eff = float(str(r0[3]).replace(",", "."))
                if len(r0) > 5:
                    cur_time = float(str(r0[5]).replace(",", "."))
            except ValueError:
                pass
        new_eff_r2 = round(best_valid_plan[0], 2)
        new_fab = float(best_valid_plan[1][6])
        new_time = float(best_valid_plan[1][11])
        is_better = (
            (new_eff_r2 > cur_eff)
            or (new_eff_r2 == cur_eff and new_fab < cur_fab - 1e-4)
            or (new_eff_r2 == cur_eff and abs(new_fab - cur_fab) <= 1e-3 and new_time < cur_time)
        )
        if is_better:
            ops.append({"op": "write", "range": f"Best_11_Datasets!A{target_row_num}", "data": [best_valid_plan[1]]})
            print(
                f"Updated Best_11_Datasets for {fn}: {cur_eff:.2f}% ({cur_fab:.3f}m, {cur_time:.2f}s) "
                f"-> {best_valid_plan[0]:.2f}% ({new_fab:.3f}m, {new_time:.2f}s)"
            )

        # Also update dedicated tab for ALL_ONE_WAY / SET_ONE_WAY
        mode_tab = MODE_TABS.get(mode)
        if mode_tab:
            m_cells = read_values(f"{mode_tab}!G{target_row_num}:L{target_row_num}")
            m_eff, m_fab, m_time = -1.0, 1e18, 1e18
            if m_cells and m_cells[0]:
                r0 = m_cells[0]
                try:
                    if len(r0) > 0 and r0[0] != "":
                        m_fab = float(str(r0[0]).replace(",", "."))
                    if len(r0) > 3 and r0[3] != "":
                        m_eff = float(str(r0[3]).replace(",", "."))
                    if len(r0) > 5 and r0[5] != "":
                        m_time = float(str(r0[5]).replace(",", "."))
                except ValueError:
                    pass
            m_better = (
                (new_eff_r2 > m_eff)
                or (new_eff_r2 == m_eff and new_fab < m_fab - 1e-4)
                or (new_eff_r2 == m_eff and abs(new_fab - m_fab) <= 1e-3 and new_time < m_time)
            )
            if m_better:
                ops.append({"op": "write", "range": f"{mode_tab}!A{target_row_num}", "data": [best_valid_plan[1]]})
                print(
                    f"Updated {mode_tab} for {fn}: {m_eff:.2f}% ({m_fab:.3f}m, {m_time:.2f}s) "
                    f"-> {best_valid_plan[0]:.2f}% ({new_fab:.3f}m, {new_time:.2f}s)"
                )

    batch_ops(ops)
    print(f"Logged {len(hist_rows)} plans for {fn} ({ver}) into Run_History starting at row {next_row}.")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python src/sheet_logger.py init | log <summary.json> [note]")
        sys.exit(1)
    if sys.argv[1] == "init":
        init_sheet()
    elif sys.argv[1] == "init-mode-tabs":
        init_mode_tabs()
    elif sys.argv[1] == "log":
        note = sys.argv[3] if len(sys.argv) > 3 else ""
        log_summary(sys.argv[2], note)
    else:
        print(f"Unknown command: {sys.argv[1]}")
        sys.exit(1)

import glob
import json
import os
import sys
from typing import Any, Dict, List

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from checker_final import poly_area, validate_single_marker
from cutting_plan import (
    BEST_RATIOS_PATH,
    CACHE_DIR,
    cache_path_for,
    dataset_signature,
    ratio_key,
)


def main() -> None:
    os.makedirs(CACHE_DIR, exist_ok=True)
    datasets: Dict[str, Dict[str, Any]] = {}
    for fn in sorted(os.listdir("dataset")):
        if not fn.endswith(".json"):
            continue
        p = os.path.join("dataset", fn)
        with open(p, "r", encoding="utf-8") as f:
            datasets[fn] = json.load(f)

    best_ratios: Dict[str, Dict[str, Any]] = {}
    if os.path.exists(BEST_RATIOS_PATH):
        try:
            with open(BEST_RATIOS_PATH, "r", encoding="utf-8") as f:
                best_ratios = json.load(f)
        except Exception:
            best_ratios = {}

    summary_files = sorted(glob.glob(os.path.join("outputs", "*_summary.json")))
    seeded_markers = 0
    skipped_invalid = 0
    scanned_summaries = 0

    for sp in summary_files:
        try:
            with open(sp, "r", encoding="utf-8") as f:
                summary = json.load(f)
        except Exception:
            continue

        fn = summary.get("dataset_file")
        if fn not in datasets:
            continue
        dataset = datasets[fn]
        mode = summary.get("rotation_mode", "FREE_180")
        best_idx = int(summary.get("best_plan_index", 0))
        plans = summary.get("plans", [])
        if best_idx < 0 or best_idx >= len(plans):
            continue
        bp = plans[best_idx]
        if not bp.get("valid", False):
            continue

        scanned_summaries += 1
        eff = float(bp.get("metrics", {}).get("overall_efficiency_pct", 0.0))
        sig = dataset_signature(dataset)
        if sig not in best_ratios or eff > float(best_ratios[sig].get("eff_pct", -1.0)):
            best_ratios[sig] = {
                "dataset_file": fn,
                "eff_pct": round(eff, 4),
                "source_summary": os.path.basename(sp),
                "plan_id": bp.get("plan_id", ""),
                "marker_plan": [
                    {"ratio": mp["ratio"], "plies": mp["plies"]}
                    for mp in bp.get("marker_plan", [])
                ],
            }

        # Check matching *_out.json to extract & verify individual markers
        out_path = sp.replace("_summary.json", "_out.json")
        if not os.path.exists(out_path):
            continue
        try:
            with open(out_path, "r", encoding="utf-8") as f:
                out_json = json.load(f)
        except Exception:
            continue

        placements_by_mid: Dict[int, List[Dict[str, Any]]] = {}
        for item in out_json.get("placements", []):
            mid = int(item.get("marker_id", 1))
            placements_by_mid.setdefault(mid, []).append(item)

        for mp in bp.get("marker_plan", []):
            mid = int(mp.get("marker_id", 1))
            ratio = {str(k): int(v) for k, v in mp.get("ratio", {}).items() if int(v) > 0}
            pls = placements_by_mid.get(mid, [])
            if not ratio or not pls:
                continue

            val = validate_single_marker(
                dataset,
                ratio,
                pls,
                rotation_mode=mode,
            )
            if not val.get("valid", False):
                skipped_invalid += 1
                continue

            L_mm = float(val["metrics"]["marker_lengths_m"][0]) * 1000.0
            m_eff = float(val["metrics"]["marker_efficiencies_pct"][0])
            min_gap = float(val["metrics"].get("min_gap_mm", 0.0))
            tot_area = sum(
                poly_area(p["vertices"]) * int(p["quantity"]) * ratio.get(str(p["size"]), 0)
                for p in dataset.get("pieces", [])
            )

            cp = cache_path_for(dataset, mode, ratio)
            should_write = True
            if os.path.exists(cp):
                try:
                    with open(cp, "r", encoding="utf-8") as f:
                        old = json.load(f)
                    if old.get("valid", False) and float(old.get("length_mm", 1e18)) <= L_mm:
                        should_write = False
                except Exception:
                    pass

            if should_write:
                entry = {
                    "valid": True,
                    "length_mm": round(L_mm, 6),
                    "efficiency_pct": round(m_eff, 6),
                    "total_area_mm2": round(tot_area, 6),
                    "min_gap_mm": round(min_gap, 6),
                    "elapsed_sec": 0.0,
                    "source": os.path.basename(out_path),
                    "placements": [
                        {
                            "set_id": int(x["set_id"]),
                            "size": str(x["size"]),
                            "piece_id": str(x["piece_id"]),
                            "vertices": x["vertices"],
                        }
                        for x in pls
                    ],
                }
                with open(cp, "w", encoding="utf-8") as f:
                    json.dump(entry, f)
                seeded_markers += 1

    with open(BEST_RATIOS_PATH, "w", encoding="utf-8") as f:
        json.dump(best_ratios, f, indent=2, ensure_ascii=False)

    print(
        f"[SEED] Scanned {scanned_summaries} valid summaries | "
        f"Seeded/updated {seeded_markers} verified markers | "
        f"Skipped invalid={skipped_invalid}"
    )
    for sig, info in sorted(best_ratios.items(), key=lambda kv: kv[1]["dataset_file"]):
        ratios_desc = ", ".join(
            f"{sum(mp['ratio'].values())}b×{mp['plies']}l" for mp in info["marker_plan"]
        )
        print(
            f"  {info['dataset_file']:24s} eff={info['eff_pct']:6.2f}% "
            f"[{ratios_desc}] ({info['source_summary']})"
        )


if __name__ == "__main__":
    main()

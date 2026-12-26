import argparse
import json
import os
import subprocess
import sys
import time

DATASET_QUEUE = [
    ("9968.json", None),
    ("V3207-BLUE.json", None),
    ("228.json", None),
    ("54304.json", None),
    ("PPJ-QJM-002-100CT.json", None),
    ("44720.json", None),
    ("232161.json", None),
    ("IN51.json", None),
    ("282626.json", None),
    ("Z80252.json", None),
    ("dev3-105-pcs.json", None),
]


def run_streamed(cmd):
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    assert proc.stdout is not None
    for line in proc.stdout:
        print(line, end="", flush=True)
    proc.wait()
    return proc.returncode


def main():
    parser = argparse.ArgumentParser(description="Run all 11 datasets and log live to Google Sheet")
    parser.add_argument("--mode", default="FREE_180", choices=["ALL_ONE_WAY", "SET_ONE_WAY", "FREE_180"])
    parser.add_argument("--time", type=float, default=6.8)
    parser.add_argument("--version", default="iter6_1_turbo_sub10s")
    parser.add_argument("--note", default="v6.1-turbo: Sub-10s FastDeadline+ParallelCold+STRtreeBox+WarmPolish")
    parser.add_argument("--prefix", default="v6_fast")
    parser.add_argument("--overrides", default="", help="Comma-separated file=sec overrides, e.g. 9968.json=240,228.json=240")
    args = parser.parse_args()

    override_map = {}
    if args.overrides:
        for item in args.overrides.split(","):
            if "=" in item:
                k, v = item.split("=", 1)
                override_map[k.strip()] = float(v.strip())

    os.makedirs("outputs", exist_ok=True)
    t_all = time.time()
    records = []

    for i, (fn, override_t) in enumerate(DATASET_QUEUE, 1):
        ds_path = os.path.join("dataset", fn)
        stem = os.path.splitext(fn)[0]
        out_path = os.path.join("outputs", f"{args.prefix}_{stem}_out.json")
        sum_path = os.path.join("outputs", f"{args.prefix}_{stem}_summary.json")
        t_limit = override_map.get(fn, override_t if override_t is not None else args.time)

        print("\n" + "=" * 80, flush=True)
        print(f"[BATCH {i}/11] Starting {fn} (mode={args.mode}, time={t_limit:.0f}s, ver={args.version})", flush=True)
        print("=" * 80, flush=True)

        rc = run_streamed([
            sys.executable, "src/cutting_plan.py", ds_path,
            "--mode", args.mode,
            "--time", f"{t_limit:.1f}",
            "--version", args.version,
            "--out", out_path,
            "--summary", sum_path,
        ])

        if os.path.exists(sum_path):
            print(f"[BATCH {i}/11] Logging {fn} to Google Sheet...", flush=True)
            log_rc = 1
            for att in range(1, 4):
                log_rc = run_streamed([
                    sys.executable, "src/sheet_logger.py", "log", sum_path, args.note,
                ])
                if log_rc == 0:
                    break
                print(f"[BATCH {i}/11] Sheet log attempt {att}/3 failed (rc={log_rc}), retrying in 3s...", flush=True)
                time.sleep(3)
            s = json.load(open(sum_path, "r", encoding="utf-8"))
            ds = json.load(open(ds_path, "r", encoding="utf-8"))
            bp = s["plans"][s["best_plan_index"]]
            m = bp["metrics"]
            records.append({
                "file": fn,
                "W": float(ds["W"]),
                "valid": bool(bp["valid"]),
                "eff": float(m["overall_efficiency_pct"]),
                "plan": bp["plan_id"],
                "markers": int(m["num_markers"]),
                "spreads": int(m["num_spreads"]),
                "fabric_m": float(m["total_fabric_m"]),
                "theo_m": float(m["theoretical_100pct_fabric_m"]),
                "waste_m": float(m["waste_fabric_m"]),
                "min_gap": float(m.get("min_gap_mm", 0.0)),
                "time_s": float(s["total_elapsed_sec"]),
                "log_rc": log_rc,
                "rc": rc,
            })
        else:
            records.append({"file": fn, "W": 0.0, "valid": False, "eff": 0.0, "rc": rc, "log_rc": -1})

    print("\n" + "=" * 105, flush=True)
    print(f"CONSOLIDATED 11-DATASET SUMMARY ({args.version}, mode={args.mode}, wall={time.time()-t_all:.1f}s)", flush=True)
    print("=" * 105, flush=True)
    print(f"{'Dataset':24s} {'W':>4s} {'Valid':>5s} {'Eff%':>7s} {'M/S':>6s} {'Fab(m)':>8s} {'100%(m)':>8s} {'Waste':>7s} {'Gap':>7s} {'Time':>6s} {'Best Plan'}", flush=True)
    tot_area = 0.0
    tot_fab_area = 0.0
    n_valid = 0
    for r in records:
        if r["valid"]:
            n_valid += 1
            tot_area += r["theo_m"] * r["W"]
            tot_fab_area += r["fabric_m"] * r["W"]
        ms = f"{r.get('markers',0)}/{r.get('spreads',0)}"
        print(
            f"{r['file']:24s} {int(r.get('W',0)):4d} {'YES' if r['valid'] else 'NO':>5s} "
            f"{r.get('eff',0.0):7.2f} {ms:>6s} {r.get('fabric_m',0.0):8.2f} "
            f"{r.get('theo_m',0.0):8.2f} {r.get('waste_m',0.0):7.2f} "
            f"{r.get('min_gap',0.0):7.4f} {r.get('time_s',0.0):6.1f} {r.get('plan','')}",
            flush=True,
        )
    global_eff = (tot_area / tot_fab_area * 100.0) if tot_fab_area > 0 else 0.0
    avg_eff = sum(r["eff"] for r in records if r["valid"]) / max(1, n_valid)
    print("-" * 105, flush=True)
    print(f"VALID: {n_valid}/{len(records)} | GLOBAL WEIGHTED EFFICIENCY (Section 7): {global_eff:.2f}% | MEAN EFFICIENCY: {avg_eff:.2f}%", flush=True)
    print("=" * 105, flush=True)

    with open(os.path.join("outputs", f"{args.prefix}_all11_report.json"), "w", encoding="utf-8") as f:
        json.dump({"version": args.version, "mode": args.mode, "valid_count": n_valid, "global_efficiency_pct": round(global_eff, 4), "mean_efficiency_pct": round(avg_eff, 4), "records": records}, f, indent=2)


if __name__ == "__main__":
    main()

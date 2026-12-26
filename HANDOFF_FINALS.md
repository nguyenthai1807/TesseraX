# HANDOFF: Finals Cutting Plan & 2D Marker Nesting Engine (IT Hackathon 2026)

> Tài liệu này dành cho chatbot / thành viên tiếp quản. **Đọc hết phần 1 (Quy tắc) trước khi sửa code.**
> Branch: `cutting_plan_v6_optimization` · Cập nhật: 2026-12-26 · Trạng thái: **v10.1, 86.7856% global, 11/11 hợp lệ (xem mục 0)**

---

## 0. Cập nhật v10.1: NFP-Sparrow (đọc trước mục 4 và 5)

**Mục 5.1 đã được giải quyết.** Penalty SDF (ô 2 mm, khoảng 48 điểm mẫu trên chu vi) được thay bằng khoảng cách tách chính xác lấy từ biên No-Fit Polygon của từng cặp chi tiết.

- File mới: `src/nfp_sparrow.hpp` (không cần thư viện ngoài), được include trong `src/marker_solver.cpp`. Lệnh build không đổi.
- Stage 2: 3/4 số luồng chạy NFP-Sparrow, phần còn lại chạy Macro-LNS. Chỉ bật khi Stage 2 còn từ 3 s trở lên.
- `MS_NFP=<số luồng>` để đổi số luồng, `MS_NFP=0` để quay về hành vi v10.0. Dòng `[STATS]` có thêm `nfp_tries / nfp_ok / nfp_bad / nfp_evals`.
- Marker 9968 `S4_M4_L4_XL4`, 30 s, 16 luồng: v10.0 giữ nguyên 82.44%, v10.1 lên 83.09%.

| Lượt chạy (FREE_180) | Global | Hợp lệ |
|---|---|---|
| v9 fast | 85.7614% | 11/11 |
| v10.0 `--time 10` (regression) | 85.7730% | 11/11 |
| v10.1 `--time 10`, cache cũ | 86.1165% | 11/11 |
| v10.1 `--time 260` | 86.7699% | 11/11 |
| v10.1 `--time 10`, cache mới | **86.7856%** | 11/11 |

| Dataset | v9.0 | v10.1 |
|---|---|---|
| 9968 | 82.0051% | 83.5118% |
| V3207-BLUE | 84.1006% | 85.0281% |
| 228 | 81.6818% | 82.6281% |
| 54304 | 87.1681% | 88.0323% |
| PPJ-QJM-002-100CT | 85.4038% | 86.2475% |
| 44720 | 87.4756% | 88.7371% |
| 232161 | 85.9178% | 87.0054% |
| IN51 | 86.2725% | 86.7616% |
| 282626 | 89.1085% | 89.7717% |
| Z80252 | 88.6368% | 90.2832% |
| dev3-105-pcs | 95.4847% | 96.2143% |

Đã thử trên 9968: `ALL_ONE_WAY`, `SET_ONE_WAY`, giới hạn bàn 6 m + tối đa 6 bộ + 40 lớp, và khoá 12 chi tiết; tất cả đều hợp lệ.

**Lưu ý**
- Kết quả 10 s với cache mới dựa vào marker đã lưu. Đơn hàng mới (cold start) chưa được đo riêng.
- `marker_solver.exe` trong commit này build bằng MSVC (`/O2 /arch:AVX2 /MT`), không cần DLL MinGW nhưng cần CPU có AVX2. Chưa build thử lại bằng `g++`.
- Các lượt chạy v10.1 chưa được log lên Google Sheet và chưa mirror sang `google_doc_analysis`.

---

## 1. Quy tắc BẮT BUỘC (không được vi phạm)

### 1.1 Luật đề vòng Chung kết
| Quy tắc | Chi tiết |
|---|---|
| Không kerf | `gap = 0`, các chi tiết được chạm nhau. Checker cho phép sai số `TOL_MM = 0.01 mm`. Solver dùng `SAFE_GAP = 0.004 mm`, `VERIFY_GAP = 0.0005 mm`. |
| Góc xoay | **Chỉ được 0° và 180°.** Không lật gương, không xoay 90° hay xoay tự do. 3 chế độ: `ALL_ONE_WAY`, `SET_ONE_WAY`, `FREE_180`. |
| Ràng buộc | Phải hỗ trợ `max_plies`, `max_sets_per_marker`, `max_table_length`, `locked_placements`, `piece_rotations`. |
| Đơn hàng | Cắt đúng số lượng tuyệt đối (không thừa, không thiếu, đủ bộ). Đề xuất **≥ 3 phương án** Cutting Plan khả thi. |
| Hợp lệ | **11/11 bộ phải `valid = True`** qua `src/checker_final.py`. Chỉ cần 1 bộ lỗi là hỏng điểm xếp hạng. |
| Pipeline thống nhất | CLI, batch runner và FastAPI `/api/plan` đều phải gọi chung **một** hàm `solve_cutting_plan(...)` trong `src/cutting_plan.py`. |

### 1.2 Quy tắc tối ưu
1. **Hiệu suất chỉ được tăng, không được giảm (monotonic).** Giữ nguyên cơ chế `outputs/marker_cache/` + `outputs/best_plan_ratios.json` + guard `--warm-start` (marker mới chỉ ghi đè cache khi ngắn hơn **và** hợp lệ).
2. Không bao giờ ghi vào cache hay chấp nhận một layout không qua được `checker_final.py`.
3. Chế độ chạy: **deep** = `--time 260` (> 255 s/bộ, không dừng sớm) dùng để tìm đột phá; **fast** = `< 10 s/bộ` (yêu cầu cũ, tạm gác lại cho đến khi có đột phá).
4. **Sau mỗi lần benchmark bắt buộc có báo cáo chẩn đoán**: so sánh logic thuật toán với đặc thù hình học của từng dataset, và chỉ ra các điểm nghẽn còn lại.
5. Log mọi lần chạy vào Google Sheet `1bs14gK7WXo7sMk6mqXk0xgzyh0jrRfyH4u6chO__YUU` (3 tab: `Dashboard`, `Best_11_Datasets`, `Run_History`):
   `python src/sheet_logger.py log <summary.json> "<note>"`
6. **Không động vào file của vòng loại** (`solver.cpp`, `solver_v29x.cpp`).
7. Đồng bộ (mirror) 100% các file Finals sang worktree `google_doc_analysis` sau mỗi lần cải tiến được xác nhận.
8. Trả lời người dùng bằng **tiếng Việt**, ngắn gọn.

### 1.3 Lệnh chuẩn (Windows PowerShell 5.1: dùng `;`, không dùng `&&`)
```powershell
g++ -O3 -march=native -std=c++17 src/marker_solver.cpp -o marker_solver.exe -lpthread
python src/cutting_plan.py dataset/9968.json --mode FREE_180 --time 260 --out o.json --summary s.json
python src/run_all_datasets.py --mode FREE_180 --time 260.0 --version <ver> --prefix <prefix> --note "<note>"
python src/seed_marker_cache.py
```
`marker_solver.exe` đã được commit sẵn trên nhánh này (ngoại lệ `!marker_solver.exe` trong `.gitignore`). Nếu sửa `src/marker_solver.cpp` hoặc máy khác thiếu DLL MinGW (`libgcc_s_seh-1.dll`, `libstdc++-6.dll`, `libwinpthread-1.dll`), build lại bằng lệnh `g++` ở trên.

---

## 2. Kiến trúc
| File | Vai trò |
|---|---|
| `src/marker_solver.cpp` | Solver C++17 đa luồng cho một marker. Stage 1: portfolio BLF + ghép cặp. Stage 2: 3 đội luồng (A = Macro-LNS, B = Sparrow GLS strip-shrink, C = Evolutionary BLF). Stage 3: tự kiểm tra hợp lệ chính xác. |
| `src/cutting_plan.py` | Orchestrator: sinh các plan (tỉ lệ size × số lớp), nest từng marker, Stage B base-refresh, Phase 2 polish warm-start, seam-compose, chọn plan tốt nhất. |
| `src/checker_final.py` | Validator theo đúng chuẩn đề bài. |
| `src/api.py` | FastAPI: `/api/plan`, `/api/nest-marker`, `/api/renest-locked`, `/api/validate`. |
| `src/run_all_datasets.py`, `src/sheet_logger.py`, `src/seed_marker_cache.py` | Chạy batch, log Google Sheet, seed cache. |
| `outputs/marker_cache/` | Marker tốt nhất từng tìm được, đặt tên `<sig>_<mode>_<ratio>.json` (đây là cốt lõi của cơ chế monotonic). |
| `outputs/best_plan_ratios.json` | Plan tốt nhất từng có cho mỗi dataset. |

---

## 3. Kỷ lục đã xác nhận (v9.0-turbo, < 10 s, 11/11 hợp lệ)
Global weighted **85.7614%** · Mean **86.6596%** · Tổng vải 7,111.10 m (baseline v5.1: 84.07%)

| Dataset | v9.0 | Ghi chú v10 WIP |
|---|---|---|
| dev3-105-pcs | 95.4846% | |
| 282626 | 89.1085% | BnB +0.003% |
| Z80252 | 88.6368% | |
| 44720 | 87.4756% | **87.55%** (ExactBnB, đã xác nhận) |
| 54304 | 87.1681% | BnB → 87.1774% |
| IN51 | 86.2725% | BnB hết thời gian (4 s), chưa ra kết quả |
| 232161 | 85.9179% | **85.95%** (ExactBnB, đã xác nhận) |
| PPJ-QJM-002-100CT | 85.4038% | |
| V3207-BLUE | 84.1006% | |
| 9968 | 82.0052% | |
| 228 | 81.6818% | |

---

## 4. Những gì commit này thay đổi (v10.0 WIP)

### 4.1 `src/marker_solver.cpp`
- **`sdf_penetration_mtv` kiểm tra SDF trước:** bỏ qua phép kiểm tra cạnh O(V1·V2) khi độ xuyên sâu SDF ≥ 3.25 mm (chắc chắn đã chồng lấn).
- `BlfStrategy::fine_stride` (lưới Y 1 mm): **chỉ bật khi đặt `MS_FINE=1`.** Đo được làm throughput Stage 2 giảm một nửa mà không tăng được gì.
- `order_mode = 14` (Selvage-Carpet Underlay: dây/viền thẳng dọc biên) và `order_mode = 15` (Periodic Balanced Mini-Wave). Cả hai đã được thêm vào portfolio, mutation và `repack_with_pair_blf`.
- Portfolio đặt lên đầu các chiến lược `{12/11, tie 0, env 0, x_weight 0}` (strict bottom-up, giữ trống dải trên cùng). Nhắm tới dev3: xếp 3 tầng `THAND` + dây `DAY`.
- `commit_best_pair`: mở rộng zigzag 3/4 chi tiết từ **cả hai đầu**.
- **Viết lại `sparrow_strip_compress` (Sparrow v2):** chỉ kẹp các chi tiết ở biên (82%) hoặc dịch cứng tại khe trống (18%) thay cho co giãn affine toàn marker; ma trận GLS thưa (bỏ giới hạn `m ≤ 600`); vòng sweep có cơ chế ép thoát khi `stagnation ≥ 3`; quét pocket bitboard dừng sớm + đánh bóng MTV 3 bước; cập nhật trọng số GLS ở cuối mỗi sweep; Exact Micro-Resolve khi còn ≤ 8 chi tiết va chạm.
- Team B: lịch bước co 3 mức (1.0×, 0.42×, 0.16×) rồi mới chuyển sang LNS.
- **Bộ đếm chẩn đoán** in ra dòng `[STATS]` trước `[DONE]` (sparrow_calls/ok, lns_calls/ok, evo_blf, sp_col0_sum, sp_mincol_sum).
- Biến môi trường debug: `MS_STEP=<mm>` ép kích thước bước co của Sparrow.

### 4.2 `src/cutting_plan.py`
- `find_even_core_plans()`: marker lõi có mọi số lượng size đều chẵn, kèm phần đuôi tính chính xác (2–3 marker). **Chỉ dùng ở chế độ deep** (`time ≥ 60 s`), tạo các plan `Plan_EC*`.
- `synthesize_optimal_bnb_plans()`: Branch-and-Bound chính xác cho bài toán set-partitioning trên mọi marker đã có trong cache (thuần Python, không cần scipy). Tạo các plan `Plan_OPT*_ExactBnB_pre`, chạy ở mọi chế độ, chi phí solve bằng 0. Hàm hỗ trợ: `inject_bnb_plans(tag, extra)` bên trong `solve_cutting_plan`.
- Chế độ deep: `k_super_cap` nâng lên `min(44, max(24, 920 // pcs_per_set))`. Stage B được tối đa `min(85 s, 32%)` trên 4 sub-marker khi còn ≥ 150 s.

---

## 5. VIỆC ĐANG DỞ (ưu tiên từ trên xuống)

### 5.1 [ĐÃ XỬ LÝ ở v10.1, xem mục 0] Stage 2 gần như không cải thiện được marker warm-start
Đo trên marker 320 chi tiết của `9968` (`S4_M4_L4_XL4`, warm-start 82.44%, 30 s, 20 luồng):
```
[STATS] sparrow_calls=57 sparrow_ok=0 lns_calls=72..78 lns_ok=0..1 evo_blf=49..52
        sp_col0_sum≈2900 (≈52 chi tiết va chạm sau bước kẹp đầu tiên)
        sp_mincol_sum=170 (bước co mặc định) → 70 khi MS_STEP=1.0  (≈1.2 chi tiết/lần)
228 (S4_M4_L2_XL2, MS_STEP=1.0): sparrow_ok=0, lns_ok=8 nhưng không lần nào ngắn hơn, mincol≈0.6/lần
```
**Diễn giải:** Sparrow v2 đưa layout về chỉ còn khoảng 1 chi tiết va chạm, nhưng không bao giờ về được 0. Các hướng cần điều tra:
1. **`sparrow_calls` luôn đúng bằng 57 ở mọi lần chạy, mọi cấu hình**: rất đáng ngờ. Hãy kiểm tra xem mỗi lần gọi có đang chạy cho đến khi chạm trần `max_total_Moves = 26000` (cộng phần gia hạn) hay không, và tính thời gian từng lần gọi.
2. Chi tiết cuối cùng còn va chạm có lẽ là một **chi tiết lớn** bị kẹp ở biên phải và không có chỗ trống. Cần ghi log chi tiết đó (diện tích, vị trí, penalty). Hướng sửa có thể: khi `col_list.size() ≤ 2`, gỡ hẳn chi tiết đó ra và chạy **Cavity Rescue** trên lưới `fine_cell` với đầy đủ `rm_fine_query` (hiện mới chạy mỗi 28 sweep và cần `verify_layout(kept)` đúng trước).
3. Penalty SDF dùng ô 2 mm, nên với chồng lấn rất nhỏ nó trả về hằng số `0.05` (bề mặt phẳng). Exact Micro-Resolve (bán kính 0.03–9 mm × 24 góc) không giúp được, chứng tỏ chồng lấn còn lại **không hề nhỏ**.
4. `lns_ok` gần bằng 0 trên `9968`: `zone_lns_improve` → `repack_with_pair_blf` thường thất bại trong `L_try = base_L*1.01+40`. Cần xem lại.

Công cụ smoke test (không đụng vào cache):
`python <scratch>/smoke_solver.py 9968.json '{"S":4,"M":4,"L":4,"XL":4}' 30 1` (tạo job.json tạm rồi gọi thẳng `marker_solver.exe`, có warm-start từ cache). Script mẫu nằm ở mục 7.

### 5.2 Exact BnB
- `IN51` và `PPJ` hết thời gian (`time_cap_s = 2.5`). Nên khởi tạo `best["all"]` bằng tổng vải của plan lịch sử để cắt nhánh sớm, và tăng `time_cap_s` ở chế độ deep.
- Chạy lại BnB **sau Phase 2** (`inject_bnb_plans("post", marker_cache)`) ngay trước `assemble_all_plans`. Phần này **chưa được nối vào code.** Lưu ý: marker của plan BnB phải có mặt trong dict `marker_cache` trong bộ nhớ, nếu không `get_nested_marker` sẽ gọi solver. Khi tiêm plan cần nạp chúng từ đĩa bằng `load_cached_marker`.

### 5.3 All-Even Core
`find_even_core_plans` có thể sinh ra phần đuôi lạ như `({'L':5},1)` hoặc `({'XL':5},1)` (1 lớp của marker 1 size). Cần lọc bỏ các phần đuôi gồm 1 size với `p=1`, hoặc chấm điểm thấp hơn.

### 5.4 Chưa làm
- (Đã chạy 260 s × 11 bộ ở v10.1, xem mục 0.) Lệnh chạy lại kèm log Google Sheet:
  `python src/run_all_datasets.py --mode FREE_180 --time 260.0 --version iter10_0_full260s --prefix v10_full --note "v10.0-full260s"`
  rồi `python src/seed_marker_cache.py`, log Google Sheet, mirror sang `google_doc_analysis`.
- Chưa mirror `src/*` của v10 sang worktree `google_doc_analysis`.
- Sau khi có đột phá: tối ưu lại về `< 10 s`.
- **Bắt buộc:** chạy regression ở chế độ fast (`--time 10`) cho 11/11 bộ để chắc chắn v10 không làm giảm kết quả v9 (đã chạy, đạt).

---

## 6. Các bài học / bẫy đã gặp
- Penalty `wall_dist` / `y_dist` chưa chuẩn hoá ở `env_mode 2/3` tạo ra khe trống 418 mm → đã chuẩn hoá về `[0, 1]` (v9).
- `synthesize_composite_warm_start`: bộ lọc trước phải nới `+90 mm` thì mới chạy được ROT180 seam slide.
- `std::bad_alloc` 2.23 GB trong `verify_layout` → đã sửa ở v7.
- Python env **không có scipy**, chỉ dùng stdlib + Shapely.
- Google Sheets OAuth có thể hết hạn → cần người dùng đăng nhập lại plugin `gsheets`.
- `.cpp` dùng line ending LF: chuỗi PowerShell `` `r`n `` khi `.Replace()` sẽ **không khớp**.

## 7. Script smoke test (`smoke_solver.py`)
```python
import json, sys, os, subprocess, tempfile
sys.path.insert(0, 'src')
from cutting_plan import load_cached_marker
ds, rj, t, warm = sys.argv[1], json.loads(sys.argv[2]), float(sys.argv[3]), sys.argv[4] == '1'
d = json.load(open('dataset/' + ds, encoding='utf-8'))
job = {"W": float(d["W"]), "rotation_mode": "FREE_180", "ratio": rj, "pieces": d["pieces"]}
td = tempfile.mkdtemp(); jp, op = os.path.join(td, 'job.json'), os.path.join(td, 'out.json')
json.dump(job, open(jp, 'w'))
cmd = [os.path.abspath('marker_solver.exe'), jp, op, f'--time={t}']
old = load_cached_marker(d, 'FREE_180', rj)
if warm and old:
    wp = os.path.join(td, 'w.json'); json.dump({"placements": old["placements"]}, open(wp, 'w'))
    cmd.append(f'--warm-start={wp}')
print('cache_eff', old and round(old['efficiency_pct'], 3))
p = subprocess.run(cmd, capture_output=True, text=True)
print('\n'.join(p.stderr.splitlines()[-6:]))
```

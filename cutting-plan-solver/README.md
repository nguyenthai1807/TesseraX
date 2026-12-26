# TesseraX Sparrow-NFP v2 (giác sơ đồ + kế hoạch cắt)

Giải thích thuật toán để thuyết trình: `THUYET_MINH_THUAT_TOAN.md`.

Lõi C++20 kiểu Sparrow, lập kế hoạch bằng OR-Tools, validator độc lập bằng Shapely.

| Thư mục | Trạng thái |
|---|---|
| `solver/` | **Bản dùng cho web (v2)**; 42/42 ca stress, 15/15 test API. Web app gọi `solver/api.py` |
| `phase3_wip/` | Các thử nghiệm Giai đoạn 3 (toán tử, mô hình đảo, Major-First). **Không biến thể nào tăng rõ hơn sai số đo, nên không gộp** |
| `scripts/`, `data_stress/` | bộ test, benchmark, ablation |
| `BAO_CAO_GIAI_DOAN_1.md`, `BAO_CAO_GIAI_DOAN_2.md`, `DATASET_AUDIT_REPORT.md` | báo cáo |

## Cài đặt (Windows)

Cần Python 3.12, Visual Studio 2022 có C++ và CPU hỗ trợ AVX2. Chạy trong thư mục `cutting-plan-solver`:

```powershell
pip install ortools shapely
git clone https://github.com/miqua2308/dataset-FinalHackathon dataset/dataset-FinalHackathon-main
.\build.bat
python solver/run.py dataset/dataset-FinalHackathon-main/228.json --preset fast
```

Không có Visual Studio thì dùng MinGW g++ trong `solver/core`. **Bắt buộc có cờ `-Wa,-muse-unaligned-vector-move`**, thiếu nó `nest.exe` có thể văng với mã `0xC0000005` (lỗi căn chỉnh stack của GCC trên Windows, PR54412). Không dùng `-ffast-math`.

```powershell
g++ -std=c++20 -O3 -mavx2 -mbmi -mbmi2 -mfma -Wa,-muse-unaligned-vector-move -DNOMINMAX -pthread nest.cpp -o nest.exe
```

## Chạy ablation trên hai máy

Hai máy khác CPU thì hiệu suất khác nhau, nên **mỗi máy phải đo mốc của chính nó** và chỉ so các biến thể trong cùng một máy. Không gộp số thô của hai máy.
Mỗi biến thể: 7 bộ × 3 hạt giống × 45 giây, một bộ một lúc với toàn bộ luồng, khoảng 16 phút.

**Máy 1** đo nhóm `a_operators`. **Máy 2** đo nhóm `b_islands`:

```powershell
# thử nhanh 15 giây trước để chắc máy đã cài đủ
$env:PYTHONIOENCODING="utf-8"; $env:ABLATION_STORE="results/ablation_may2.json"
python scripts/ablation.py run thu --dir phase3_wip/b_islands --time 15 --seeds 1 --env HALVE=1 ISL=1 CHASE=1
# mốc và các biến thể
python scripts/ablation.py run m1 --dir phase3_wip/b_islands --time 45 --env HALVE=1
python scripts/ablation.py run m1+chase --dir phase3_wip/b_islands --time 45 --env HALVE=1 CHASE=1
python scripts/ablation.py run m1+islands --dir phase3_wip/b_islands --time 45 --env HALVE=1 ISL=1
python scripts/ablation.py run m1+islands+chase --dir phase3_wip/b_islands --time 45 --env HALVE=1 ISL=1 CHASE=1
python scripts/ablation.py show m1 m1+chase m1+islands m1+islands+chase
```

Xong thì commit `results/ablation_may2.json`.

## Ablation máy 1 (đủ 105/105 lượt, mọi sơ đồ hợp lệ)

Tỷ lệ cỡ cố định, 45 giây, 16 luồng, trung bình 3 hạt giống (%). Số liệu gốc: `results/ablation_may1.json`.

| Bộ | Giai đoạn 2 | m1 | m1+ruin | m1+xswap | m1+strips |
|---|---|---|---|---|---|
| 9968 | 84,99 | 85,23 | 84,73 | 85,18 | 85,09 |
| 228 | 86,22 | 85,56 | 85,67 | 85,78 | 85,54 |
| V3207-BLUE | 85,78 | 86,42 | 86,46 | 86,67 | 86,91 |
| 54304 | 87,91 | 88,01 | 87,65 | 88,17 | 87,83 |
| PPJ-QJM-002 | 88,71 | 88,35 | 88,62 | 88,38 | 88,59 |
| 232161 | 87,25 | 87,61 | 87,24 | 87,44 | 87,65 |
| dev3 | 95,15 | 95,15 | 95,15 | 95,15 | 95,15 |
| **Chênh so với Giai đoạn 2** | | +0,05 ± 0,13 | −0,07 ± 0,13 | +0,11 ± 0,13 | +0,11 ± 0,17 |
| **Chênh so với m1** | | | −0,11 ± 0,12 | +0,07 ± 0,12 | +0,06 ± 0,13 |

- `m1`: siết sai số nở, hạ khe, chia đôi trọng số GLS. `ruin`: Ruin & Recreate. `xswap`: hoán đổi khác cỡ. `strips`: ép dải dài sát biên.
- **Chưa biến thể nào tăng rõ hơn sai số đo**, nên chưa biến thể nào qua cổng ablation.
- Vài phút đầu của `m1+strips` máy có biên dịch code ở mức ưu tiên thấp, số có thể lệch nhẹ.

# Cutting Plan Solver (giác sơ đồ + kế hoạch cắt)

Lõi C++20 kiểu Sparrow, lập kế hoạch bằng OR-Tools, validator độc lập bằng Shapely.

| Thư mục | Trạng thái |
|---|---|
| `solver/` | **Bản dùng được** (Giai đoạn 2): 42/42 ca stress, 15/15 test API. Web app gọi `solver/api.py` |
| `phase3_wip/a_operators/` | Đang thử: Ruin & Recreate, hoán đổi khác cỡ, ép dải dài. Chưa chạy lại đủ 42 ca |
| `phase3_wip/b_islands/` | Đang thử: mô hình đảo, đuổi theo, Set-Flip. **Mới biên dịch được, chưa chạy lần nào** |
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

## Chạy ablation trên hai máy

Hai máy khác CPU thì hiệu suất khác nhau, nên **mỗi máy phải đo mốc của chính nó** và chỉ so các biến thể trong cùng một máy. Không gộp số thô của hai máy.
Mỗi biến thể: 7 bộ × 3 hạt giống × 45 giây, một bộ một lúc với toàn bộ luồng, khoảng 16 phút.

**Máy 1** đo nhóm `a_operators`. **Máy 2** đo nhóm `b_islands`:

```powershell
# thử nhanh 15 giây trước, vì bản này chưa chạy lần nào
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

## Ablation máy 1 (tạm, biến thể `strips` chưa đo xong)

Chênh so với bản Giai đoạn 2, trung bình ± sai số chuẩn (điểm %), tỷ lệ cỡ cố định:

| Biến thể | Chênh |
|---|---|
| `m1`: siết sai số nở, hạ khe, chia đôi trọng số GLS | +0,05 ± 0,13 |
| `m1+ruin`: Ruin & Recreate | −0,07 ± 0,13 |
| `m1+xswap`: hoán đổi khác cỡ | +0,11 ± 0,13 |

Chưa biến thể nào tăng rõ hơn sai số đo.

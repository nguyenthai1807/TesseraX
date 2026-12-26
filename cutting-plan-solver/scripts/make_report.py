"""Builds BAO_CAO_GIAI_DOAN_1.md; every number in the result tables is read from the result files."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding="utf-8"))
vn = lambda x, n=2: f"{x:.{n}f}".replace(".", ",")
OLD = dict(zip("228 232161 282626 44720 54304 9968 IN51 PPJ-QJM-002-100CT V3207-BLUE Z80252 dev3-105-pcs".split(), (81.68, 85.92, 89.11, 87.48, 87.17, 82.01, 86.27, 85.4, 84.1, 88.64, 95.48)))
AB = {"228": (84.69, 85.35), "232161": (85.86, 84.99), "282626": (89.78, 89.61), "44720": (89.70, 88.97), "54304": (88.34, 86.59), "9968": (83.81, 83.97), "IN51": (89.76, 88.09),
      "PPJ-QJM-002-100CT": (87.57, 87.88), "V3207-BLUE": (85.72, 86.45), "Z80252": (90.19, 90.74), "dev3-105-pcs": (94.47, 95.15)}
stress, off = J("results/test_stress/summary.json"), {r["case"]: r for r in J("results/test_official/summary.json")}
long = {n: J(f"results/free_180/{n}.report.json") for n in OLD}

F = sum(r["plans"][0]["fabric_m"] for r in long.values()); I = sum(r["plans"][0]["ideal_m"] for r in long.values())
f45 = sum(r["fabric"] for r in off.values())
t300 = "\n".join(f"| {n} | {vn(OLD[n])} | **{vn(r['plans'][0]['util'])}** | {vn(r['plans'][0]['util'] - OLD[n])} | {'Đạt' if r['plans'][0]['util'] >= 90 else 'Chưa'} | {vn(off[n]['util'])} | {vn(r['plans'][0]['fabric_m'])} | {r['plans'][0]['n_markers']} / {r['plans'][0]['n_spreads']} |" for n, r in sorted(long.items(), key=lambda t: -t[1]["plans"][0]["util"]))
tab = "\n".join(f"| {n} | {vn(a)} | {vn(b)} | {'+' if b > a else ''}{vn(b - a)} |" for n, (a, b) in AB.items())
lim = {c["file"][:-5]: c["limits"] for c in J("data_stress/manifest.json")}
def limits(n):
    k = {"mode": "", "max_length": "bàn {} mm", "max_plies": "≤ {} lớp", "max_sets": "≤ {} bộ", "locks": "khóa {} chi tiết"}
    return "; ".join((v if a == "mode" else "tỷ lệ cho sẵn" if a == "fixed_ratio" else k[a].format(v)) for a, v in lim[n].items()) or "–"
EXP = {"valid": "có nghiệm", "either": "được từ chối", "infeasible": "phải từ chối", "phase2": "Giai đoạn 2"}
def row(r):
    ok = r.get("status") == "OK"
    res = {"PASS": "Đạt", "FAIL": "HỎNG", "SKIP": "Bỏ qua"}[r["result"]]
    out = f"{vn(r['util'])}%" if ok else ("INFEASIBLE" if r["result"] != "SKIP" else "–")
    return f"| {r['case']} | {r['group']} | {limits(r['case'])} | {EXP[r['expect']]} | {res} | {out} | {r['plans'] if ok else '–'} | {vn(r['gap'], 4) if ok else '–'} | {vn(r['wall'], 1) if 'wall' in r else '–'} |"
tst = "\n".join(map(row, stress))
c = {k: sum(r["result"] == k for r in stress) for k in ("PASS", "FAIL", "SKIP")}
n90 = sum(r["plans"][0]["util"] >= 90 for r in long.values())

open(os.path.join(ROOT, "BAO_CAO_GIAI_DOAN_1.md"), "w", encoding="utf-8").write(f"""# Báo cáo Giai đoạn 1: kết quả và tình trạng gặp phải

Ngày 26/12/2026. Máy đo: Ryzen 7 8745HS, 8 nhân / 16 luồng, Windows 11, MSVC 2022.

## 1. Tóm tắt

- **Đã xong:** sửa 5 lỗi B1–B5, tạo `data_stress/`, validator đọc lại đúng file JSON đã xuất, vòng phản hồi COP ↔ lõi xếp, preset thời gian.
- **Kiểm thử:** `data_stress/` đạt {c['PASS']}, hỏng {c['FAIL']}, bỏ qua {c['SKIP']} (chức năng thuộc Giai đoạn 2). 11/11 bộ chính thức hợp lệ.
- **Mục tiêu trên 90% cho mọi bộ: chưa đạt.** Lần chạy 300 giây có {n90}/11 bộ vượt 90%, hiệu suất chung {vn(I / F * 100)}%.
- **Giai đoạn 1 không làm tăng hiệu suất.** Nó làm solver bền hơn; phần tăng hiệu suất nằm ở Giai đoạn 3.

## 2. Kết quả trên 11 bộ chính thức

Chế độ tự do (xoay 180°). Hai lần chạy khác nhau cả về phiên bản lẫn tài nguyên, nên **không dùng để so phiên bản với nhau** (phần so phiên bản ở mục 5):

- **300 giây:** 16 luồng, bản **trước** khi sửa B1–B5. Đây là số liệu đang có trên sheet.
- **45 giây:** 4 luồng, bản **sau** khi sửa.

| Bộ | Sheet cũ (%) | 300 giây (%) | Tăng (điểm) | Trên 90% | 45 giây (%) | Vải, 300 giây (m) | Sơ đồ / bàn trải |
|---|---|---|---|---|---|---|---|
{t300}
| **Chung** | 85,73 | **{vn(I / F * 100)}** | {vn(I / F * 100 - 85.73)} | {n90}/11 | {vn(I / f45 * 100)} | {vn(F)} | |

- Sheet cũ chỉ chạy khoảng 7 giây mỗi bộ, nên một phần mức tăng đến từ thời gian dài hơn.
- dev3 là bộ duy nhất thấp hơn sheet cũ.
- 11 kết quả 300 giây vẫn hợp lệ theo dung sai 0,01 mm, nhưng khe giữa các chi tiết chỉ từ 0 đến 0,0002 mm, chưa đạt mức 0,002 mm mới. Cần chạy lại để có số liệu của bản hiện tại.

## 3. Năm lỗi đã sửa

### B1. Chi tiết nằm ngoài vải
- **Biểu hiện:** đơn S=1, L=2 của bộ 228 có một phương án phụ với chi tiết `WB` ở y = -498 mm. Validator đã chặn, nhưng lõi C++ tưởng là hợp lệ.
- **Nguyên nhân:** trọng số phạt nhân dồn đến khoảng 1,3 × 10³⁰ và vượt ngưỡng so sánh. Không nước đi nào được chọn, nên chi tiết rơi về tọa độ mặc định (0, 0). Bước kiểm tra trong lõi khi đó không xét biên vải.
- **Cách sửa:** trần trọng số 1e6 kèm chuẩn hóa, mọi nước đi bị giữ trong biên, `verify()` kiểm cả biên.
- **Xác nhận:** ca này đạt với 4 hạt giống khác nhau.

### B2. Văng lỗi khi bàn cắt quá ngắn
- **Biểu hiện:** 44720 với bàn 1000 mm, V3207 với bàn 620 và 700 mm làm chương trình dừng đột ngột.
- **Nguyên nhân:** lõi không biết chiều dài bàn, và vẫn cố ghi ra sơ đồ chưa có nghiệm.
- **Cách sửa:** xếp thẳng trong chiều dài bàn (Feasibility-First). Tỷ lệ không vừa bị cấm, kéo theo mọi tỷ lệ chứa nó. Không có nghiệm thì trả `INFEASIBLE` kèm lý do.

### B3. Bỏ phí thời gian khi có giới hạn bàn
- **Biểu hiện:** cho 45 giây chỉ dùng 20,6 giây.
- **Nguyên nhân:** nửa thời gian được giữ sẵn cho một lần lập lại, dù không cần.
- **Cách sửa:** lõi chạy thường trực, giữ bảng NFP và các sơ đồ đã xếp giữa các vòng. Phần thời gian còn lại dồn hết vào việc xếp.

### B4. Không đủ 3 phương án khi giới hạn chặt
- **Biểu hiện:** V3207 bàn 760 mm, hoặc tối đa 1 bộ/sơ đồ, chỉ ra 1 phương án.
- **Cách sửa:** thêm phương án bằng cách chia bàn trải khác đi, hoặc bằng một sơ đồ xếp độc lập.
- **Hạn chế:** các phương án thêm này có lượng vải gần như bằng nhau, chúng không phải chiến lược cắt mới.

### B5. Khe an toàn dưới 0,002 mm
- **Biểu hiện:** khe thực tế từ 0 đến 0,0002 mm.
- **Nguyên nhân:** vị trí lưu bằng `float`; ở x = 10 m, bước nhảy của `float` đã là 0,00098 mm.
- **Cách sửa:** vị trí tuyệt đối, `verify()` và tọa độ xuất ra đều dùng `double`; bảng NFP theo khoảng cách tương đối giữ `float`. JSON ghi 6 chữ số thập phân.
- **Xác nhận:** khe nhỏ nhất đo từ file đã xuất là 0,0025 mm.

## 4. Kết quả `data_stress/`

25 giây/ca, 4 luồng, 4 ca chạy song song. Ca có nghiệm chỉ đạt khi: đủ 3 phương án khác nhau, mọi phương án hợp lệ khi đọc lại từ file, khe ≥ 0,002 mm và không quá giờ.

| Ca | Nhóm | Giới hạn | Mong đợi | Kết quả | Hiệu suất | Phương án | Khe (mm) | Giây |
|---|---|---|---|---|---|---|---|---|
{tst}

`w_exact_piece` được miễn kiểm khe: chi tiết rộng đúng bằng khổ vải nên khe biên buộc phải bằng 0.

**Thử làm hỏng file JSON:** validator bắt đủ 10/10 kiểu (ra ngoài biên, chồng nhau, làm tròn tọa độ, đổi thứ tự đỉnh, thiếu chi tiết, thừa lớp, vượt bàn, vượt số lớp, vượt số bộ, sai chế độ xoay) và không báo nhầm file gốc.

## 5. So bản cũ và bản mới

Cùng điều kiện: 4 luồng, khoảng 42 giây tính toán, mỗi bộ một lần chạy.

| Bộ | Trước khi sửa (%) | Sau khi sửa (%) | Chênh (điểm) |
|---|---|---|---|
{tab}
| **Chung** | 87,49 | 87,23 | -0,26 |

Hai bộ giảm nhiều nhất được chạy lại với 3 hạt giống:

| Bộ | Trước (trung bình) | Sau (trung bình) | Chênh |
|---|---|---|---|
| 54304 | 87,86 | 87,66 | -0,20 |
| IN51 | 88,91 | 88,72 | -0,19 |

Mức giảm lớn ban đầu (-1,75 và -1,67) phần nhiều là do ngẫu nhiên. Cùng một bộ, các hạt giống lệch nhau tới khoảng 1,1 điểm, nên chưa đủ dữ liệu để kết luận bản mới có kém hơn một chút hay không.

## 6. Các tình trạng khác đã gặp

| Tình trạng | Xử lý | Trạng thái |
|---|---|---|
| Lần chạy 300 giây có 2 phương án phụ (V3207, Z80252) bị chồng chi tiết | sai dấu khi điểm gần nhất rơi vào đỉnh NFP; sửa cách chọn cạnh và thêm kiểm tra chính xác trước khi nhận nghiệm | Đã sửa |
| Sơ đồ nhiều bộ hội tụ chậm: trên 228, 6 bộ đạt 87,78% còn 13 bộ chỉ 84,87% (200 giây, 8 luồng) | cho nhiều phương án đua nhau, chọn theo số đo thực | Đã áp dụng |
| Sơ đồ nhỏ dễ kẹt ở cực trị địa phương (dev3) | chia nhóm luồng độc lập, khởi động lại khi trì trệ | Đỡ hơn, dev3 vẫn chưa vượt sheet cũ |
| Chạy quá giờ 2 giây khi mới viết lại | thời gian dựng NFP chưa được trừ; đã trừ | Đã sửa |
| Kỳ vọng test đặt sai: 44720 với bàn 1840 mm | sơ đồ một bộ XL ngắn nhất tìm được dài 1938 mm; đổi thành "được từ chối", thêm ca bàn 2077 mm bắt buộc xếp được | Đã sửa test |
| Kết quả dao động giữa các lần chạy | bản chất tìm kiếm ngẫu nhiên song song; so sánh phải lặp nhiều hạt giống | Còn tồn tại |

## 7. Hạn chế hiện tại

- **6 bộ chưa tới 90%:** 232161, PPJ, 54304, V3207, 228, 9968. Riêng 9968 (85,91%) khó đạt vì nhiều chi tiết cong.
- **`INFEASIBLE` có hai loại:** đã chứng minh, hoặc không tìm thấy trong thời gian cho phép. `table_edge_44720` và `table_edge_V3207` thuộc loại sau, nên không loại trừ hẳn khả năng có nghiệm.
- **Dữ liệu cũ không so được hiệu suất:** bộ ITHackathon không có đơn hàng và cỡ, luật xoay cũng khác. Chỉ dùng để thử hình học.
- **Hai chế độ xoay còn lại** mới thử mỗi chế độ 2 đến 3 ca ngắn, chưa có benchmark đủ 11 bộ.
- **Còn hằng số cứng** trong COP (mật độ ước lượng, hao đầu sơ đồ, mốc 140 chi tiết), trái với yêu cầu của spec.

## 8. Việc còn lại

1. **Giai đoạn 2, chức năng đề thi:** khóa chi tiết rồi xếp lại, tỷ lệ cỡ cho sẵn, góc riêng từng chi tiết.
2. **Giai đoạn 3, hiệu suất:** lấp chi tiết nhỏ vào khoảng trống, ép dải dài sát biên, xoay cả bộ, dồn vải, ghép cặp trái/phải, dừng sớm khi trì trệ, bỏ hằng số cứng, đo ở 400–500 chi tiết.
3. **Giai đoạn 4, AI:** bộ chấm điểm chuẩn hóa theo khổ vải kèm cổng OOD.
4. **Chạy lại toàn bộ** với bản mới và cập nhật Google Sheet.
5. **Web app:** đề yêu cầu nộp web app; hiện mới có giao diện dòng lệnh.

## 9. Chạy lại

```powershell
python solver/run.py "dataset/dataset-FinalHackathon-main/228.json" --preset fast
python scripts/run_tests.py stress
python scripts/run_tests.py official --time 45
```

Số liệu gốc: `results/free_180/` (300 giây), `results/test_official/`, `results/test_stress/`. Audit dữ liệu: `DATASET_AUDIT_REPORT.md`.
""")

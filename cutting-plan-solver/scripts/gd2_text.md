# Báo cáo Giai đoạn 2: chức năng đề thi, dọn COP và API

Ngày 26/12/2026. Máy đo: Ryzen 7 8745HS, 8 nhân / 16 luồng, Windows 11.

## 1. Tóm tắt

- **Đủ ba chức năng còn thiếu:** khóa chi tiết rồi xếp lại, tỷ lệ cỡ cho sẵn hoặc tự gợi ý, khóa góc 0°/180° từng chi tiết.
- **Kiểm thử:** `data_stress/` đạt **42/42**, test API đạt **{{API_N}}**.
- **Benchmark:** {{RUNS}} lần chạy (11 bộ × 3 chế độ × 3 hạt giống), {{OK}}/{{RUNS}} hợp lệ, không lần nào quá 45 giây.
- **Hiệu suất chung ở 45 giây:** tự do {{FREE}}%, mỗi bộ 1 chiều {{SET}}%, tất cả 1 chiều {{ONE}}%.
- **Mục tiêu trên 90% cho mọi bộ: chưa đạt.** Ở chế độ tự do, {{N90}}/11 bộ có trung bình từ 90%.
- **Ưu tiên từ đây là hiệu suất vải**, không phải thời gian chạy. Giai đoạn 2 gần như không đổi hiệu suất ({{DIFF}} điểm so với Giai đoạn 1). Đề xuất cho Giai đoạn 3 ở mục 8.

## 2. Chức năng mới

### Khóa chi tiết và xếp lại
- Chi tiết khóa là vật cản đứng yên. Kết quả trả lại tọa độ của chúng đúng từng chữ số.
- Nếu sơ đồ gửi vào đang hợp lệ, kết quả không bao giờ dài hơn nó, vì solver lấy chính sơ đồ đó làm điểm xuất phát.
- Bộ thiếu chi tiết được báo và tự bù đủ. Các sơ đồ khác trong kế hoạch giữ nguyên.
- Bị từ chối kèm lý do: chi tiết khóa chồng nhau, nằm ngoài vải, bị lật, hoặc trái chế độ xoay.

### Tỷ lệ cỡ cố định
- Người dùng nhập số bộ từng cỡ, hoặc để trống để solver thử nhiều tỷ lệ gần với đơn hàng rồi xếp hạng theo hiệu suất.

### Khóa góc từng chi tiết
- Dùng ở chế độ tự do, áp dụng cho một chi tiết ở mọi cỡ hoặc chỉ một cỡ. Validator kiểm tra lại góc trong file kết quả.

### Ba ca trước đây bị bỏ qua

| Ca | Kết quả | Hiệu suất cả kế hoạch | Khe (mm) | Giây | Ghi chú |
|---|---|---|---|---|---|
{{NEW3}}

Trong hai ca khóa, một chi tiết lớn bị kéo đè lên hàng xóm trước khi khóa. Vì vậy sơ đồ mới có thể dài hơn sơ đồ gốc: đó là cái giá của vị trí người dùng chọn.

## 3. Bỏ hằng số cứng trong COP

| Trước | Bây giờ |
|---|---|
| `U_INF` = 0,88 | hệ số dài đo trên sơ đồ mẫu của chính mã hàng |
| `END_LOSS` = 60 mm | đo khoảng trống lồi lõm ở hai đầu sơ đồ mẫu |
| 140 chi tiết/sơ đồ | dừng ở số bộ mà thêm bộ không còn lợi hơn 1%, hoặc khi máy xếp quá chậm |

Còn 4 tham số không thứ nguyên trong `cop.py`: `MARGINAL`, `FIRST_LAYOUT`, `MARKER_COST`, `SPLIT_COST`. Chúng là chính sách tìm kiếm, không phụ thuộc mã hàng, nhưng vẫn là số do tôi chọn.

## 4. `solver/api.py` cho web app

| Hàm | Việc |
|---|---|
| `solve_order(data, ...)` | kế hoạch cắt tự động, từ 3 phương án |
| `solve_fixed_ratio(data, ratio, ...)` | một sơ đồ theo tỷ lệ; `ratio=None` để gợi ý |
| `repack(data, result, marker_id, locked, ...)` | xếp lại quanh chi tiết khóa |
| `check(data, result, ...)` | kiểm tra kết quả chỉnh tay, báo thiếu chi tiết |
| `draw(data, plan)`, `export(response, folder, name, data)` | hình SVG, xuất JSON và báo cáo |

```python
import api
r = api.solve_order(data, mode="free_180", max_length=6000, preset="standard")
if r["status"] == "OK":
    best = r["plans"][0]
    best["kpis"], best["proposed"], best["result"]   # 8 chỉ tiêu, 3 giá trị đề xuất, file nộp
else:
    r["reasons"]                                     # INFEASIBLE, INVALID_INPUT hoặc FAILED
```

- Mọi hàm trả về dict gửi thẳng thành JSON. Dữ liệu người dùng nhập sai trở thành `INVALID_INPUT` kèm lý do.
- Preset: `fast` 25 giây, `standard` 45 giây, `quality` 300 giây. Khi cần hiệu suất cao nhất, dùng `quality`.
- Hai lệnh gọi song song không lẫn dữ liệu, nhưng chia nhau CPU nên mỗi lệnh xếp kém hơn.
- Lõi mới build và thử trên Windows. Triển khai lên máy chủ Linux phải biên dịch lại; **chưa thử**.

| Test API | Kết quả |
|---|---|
{{API}}

## 5. Benchmark 11 bộ, ba chế độ xoay

45 giây/lần, 3 hạt giống. Máy chạy 4 phiên song song nên **mỗi phiên chỉ có 4 luồng**; chạy riêng với 16 luồng có thêm sức tính. Ô ghi trung bình, trong ngoặc là thấp nhất và cao nhất (%).

| Bộ | Tự do 180° | Mỗi bộ 1 chiều | Tất cả 1 chiều |
|---|---|---|---|
{{MODES}}

- Cả {{PLANS}} phương án xuất ra đều hợp lệ, mỗi lần chạy có ít nhất {{MINPLANS}} phương án. Khe nhỏ nhất {{GAP}} mm.
- 228 và 9968 mất nhiều nhất ở chế độ một chiều: chi tiết thon, không được xoay 180° để lồng vào nhau.
- Độ lệch lớn nhất giữa các hạt giống trên cùng một bộ là {{SPREAD}} điểm.

### Phương án tốt nhất ở chế độ tự do

| Bộ | Hiệu suất (%) | Vải (m) | Sơ đồ / bàn | Lớp đề xuất | Bộ đề xuất | Bàn đề xuất (mm) | Số bộ từng cỡ × số lớp |
|---|---|---|---|---|---|---|---|
{{BEST}}

## 6. So với Giai đoạn 1

Chế độ tự do, cùng 45 giây, 4 luồng, 3 hạt giống.

| Bộ | GĐ 1 (%) | GĐ 2 (%) | Chênh | Độ lệch hạt giống GĐ 1 | Độ lệch hạt giống GĐ 2 |
|---|---|---|---|---|---|
{{AB}}

- 228 tăng rõ nhất. **PPJ và 9968 giảm khoảng 0,8 đến 1 điểm.** Tôi chưa xác định chắc nguyên nhân; nghi ngờ phần đo mẫu lấy bớt thời gian xếp và dải số bộ được chọn chưa hợp với hai bộ này.
- Mức chênh chung nằm trong khoảng dao động giữa các hạt giống, nên chưa thể coi là cải thiện.

## 7. Tình trạng đã gặp

| Tình trạng | Nguyên nhân và xử lý |
|---|---|
| Hao đầu sơ đồ đo ra 1 mm hoặc 816 mm | hồi quy trên 3 điểm quá nhiễu; đổi sang đo trực tiếp khoảng trống ở hai đầu |
| Hai ca đạt test nhưng hiệu suất tụt mạnh (81% xuống 71%, 82% xuống 74%) | phép dò bắt đầu quá dày với sơ đồ 1–2 bộ, COP thu về 1 bộ/sơ đồ; đã sửa và phục hồi |
| 3 ca stress quá giờ, tệ nhất 36/25 giây | thử sơ đồ quá lớn, một lượt xếp không dừng giữa chừng; đã sửa |
| 4 lần benchmark quá giờ, tệ nhất 58/45 giây | lõi tự gia hạn khi chưa có nghiệm; đã sửa |
| Một test API báo sai | test giả định hai chi tiết chồng nhau trong khi không chồng; đã sửa test |

Sau bản sửa quá giờ cuối cùng, tôi chạy lại 33 lần của chế độ một chiều, toàn bộ stress và test API. **66 lần của hai chế độ kia là từ bản ngay trước đó**; chúng không vượt giờ.

Hạn chế còn lại: với 9968, riêng dựng bảng NFP mất tới 10 giây khi chỉ có 4 luồng và máy đang bận, nên ngân sách dưới khoảng 15 giây là không thực tế.

## 8. Đề xuất Giai đoạn 3, ưu tiên hiệu suất

Đo bằng cùng bộ benchmark, ít nhất 3 hạt giống, và chỉ giữ thay đổi nào tăng hiệu suất rõ hơn mức nhiễu.

1. **Ruin & Recreate theo cụm** và hoán đổi cặp: nhấc 3–6 chi tiết lân cận đặt lại, để thoát cực trị địa phương và giảm lệch giữa các hạt giống.
2. **Ghép cặp bằng hình học** (0°–180° và trái/phải) cho các tấm lớn. Nhắm vào 228, V3207, 9968.
3. **Lấp chi tiết nhỏ** vào khoảng trống, kéo chi tiết ở mép phải vào trong.
4. **Set-Flip** cho chế độ mỗi bộ 1 chiều; ép dải dài sát biên; dồn vải.
5. **Tìm lại phần mất ở PPJ và 9968.**
6. **Chạy `quality` 300 giây, 16 luồng** cho cả 11 bộ rồi cập nhật Google Sheet. Lần chạy 300 giây trước (bản cũ) đạt 89,13% và 5/11 bộ trên 90%.

9968 còn cách mốc 90% khoảng 7 điểm ở 45 giây, nên tôi không hứa đạt được với bộ này.

## 9. Chạy lại

```powershell
python scripts/run_tests.py stress
python scripts/test_api.py
python scripts/benchmark.py --time 45
python solver/run.py "dataset/dataset-FinalHackathon-main/228.json" --preset quality
```

Số liệu gốc: `results/benchmark/runs.json`, `results/test_stress/summary.json`, `results/test_api.json`.

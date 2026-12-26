# Báo cáo Giai đoạn 2: chức năng đề thi, dọn COP và API

Ngày 26/12/2026. Máy đo: Ryzen 7 8745HS, 8 nhân / 16 luồng, Windows 11.

## 1. Tóm tắt

- **Đủ ba chức năng còn thiếu:** khóa chi tiết rồi xếp lại, tỷ lệ cỡ cho sẵn hoặc tự gợi ý, khóa góc 0°/180° từng chi tiết.
- **Kiểm thử:** `data_stress/` đạt **42/42**, test API đạt **15/15**.
- **Benchmark:** 99 lần chạy (11 bộ × 3 chế độ × 3 hạt giống), 99/99 hợp lệ, không lần nào quá 45 giây.
- **Hiệu suất chung ở 45 giây:** tự do 87,35%, mỗi bộ 1 chiều 86,24%, tất cả 1 chiều 84,03%.
- **Mục tiêu trên 90% cho mọi bộ: chưa đạt.** Ở chế độ tự do, 3/11 bộ có trung bình từ 90%.
- **Ưu tiên từ đây là hiệu suất vải**, không phải thời gian chạy. Giai đoạn 2 gần như không đổi hiệu suất (+0,12 điểm so với Giai đoạn 1). Đề xuất cho Giai đoạn 3 ở mục 8.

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
| locked_228 | Đạt | 83,83% | 0,0025 | 22,6 | sơ đồ 1: 4,2724 -> 4,29 m |
| locked_9968 | Đạt | 77,92% | 0,0025 | 3,0 | sơ đồ 1: 1,8527 -> 2,0218 m |
| fixed_ratio_228 | Đạt | 84,51% | 0,0025 | 24,6 | tỷ lệ 1/2/2/1 |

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
| `repack_keeps_locks_and_is_never_longer` | Đạt |
| `repack_everything_locked` | Đạt |
| `repack_restores_missing_piece` | Đạt |
| `repack_lock_by_angle_and_offset` | Đạt |
| `repack_rejects_bad_locks` | Đạt |
| `repack_per_set_one_way` | Đạt |
| `repack_all_one_way` | Đạt |
| `repack_in_full_plan_keeps_other_markers` | Đạt |
| `angle_locks` | Đạt |
| `angle_lock_whole_order` | Đạt |
| `fixed_ratio` | Đạt |
| `suggested_ratio` | Đạt |
| `kpis_add_up` | Đạt |
| `bad_input` | Đạt |
| `parallel_calls_do_not_interfere` | Đạt |

## 5. Benchmark 11 bộ, ba chế độ xoay

45 giây/lần, 3 hạt giống. Máy chạy 4 phiên song song nên **mỗi phiên chỉ có 4 luồng**; chạy riêng với 16 luồng có thêm sức tính. Ô ghi trung bình, trong ngoặc là thấp nhất và cao nhất (%).

| Bộ | Tự do 180° | Mỗi bộ 1 chiều | Tất cả 1 chiều |
|---|---|---|---|
| dev3-105-pcs | **94,98** (94,64–95,15) | **93,50** (90,37–95,15) | **95,15** (95,15–95,15) |
| Z80252 | **90,54** (90,49–90,64) | **89,60** (89,26–89,83) | **89,56** (89,22–89,98) |
| 282626 | **90,01** (89,70–90,34) | **89,10** (89,00–89,25) | **88,14** (87,69–88,77) |
| IN51 | **89,07** (88,97–89,12) | **88,56** (87,52–89,18) | **86,24** (85,82–86,79) |
| 44720 | **88,94** (88,51–89,58) | **87,86** (87,36–88,37) | **87,11** (86,84–87,33) |
| 54304 | **87,25** (86,59–87,77) | **85,85** (85,70–86,06) | **86,38** (85,07–87,11) |
| PPJ-QJM-002-100CT | **86,49** (86,24–86,74) | **85,80** (85,51–86,27) | **83,86** (83,71–83,95) |
| 228 | **86,16** (85,87–86,48) | **83,41** (82,79–84,09) | **76,61** (75,99–76,95) |
| 232161 | **86,16** (85,70–86,44) | **85,16** (84,55–85,80) | **85,19** (84,82–85,82) |
| V3207-BLUE | **86,05** (85,66–86,35) | **85,66** (85,51–85,76) | **83,73** (83,13–84,31) |
| 9968 | **83,25** (82,95–83,58) | **81,96** (81,55–82,41) | **76,01** (75,86–76,21) |
| **Chung** | **87,35** (87,09–87,50) | **86,24** (86,15–86,35) | **84,03** (83,90–84,12) |

- Cả 558/558 phương án xuất ra đều hợp lệ, mỗi lần chạy có ít nhất 3 phương án. Khe nhỏ nhất 0,0025 mm.
- 228 và 9968 mất nhiều nhất ở chế độ một chiều: chi tiết thon, không được xoay 180° để lồng vào nhau.
- Độ lệch lớn nhất giữa các hạt giống trên cùng một bộ là 4,78 điểm.

### Phương án tốt nhất ở chế độ tự do

| Bộ | Hiệu suất (%) | Vải (m) | Sơ đồ / bàn | Lớp đề xuất | Bộ đề xuất | Bàn đề xuất (mm) | Số bộ từng cỡ × số lớp |
|---|---|---|---|---|---|---|---|
| dev3-105-pcs | 95,15 | 39,41 | 1 / 1 | 7 | 15 | 5631 | 15 × 7 |
| Z80252 | 90,64 | 663,90 | 3 / 3 | 290 | 3 | 1858 | 1/1/1/0 × 290; 1/1/0/1 × 80; 0/0/0/3 × 40 |
| 282626 | 90,34 | 665,60 | 3 / 3 | 105 | 3 | 3305 | 1/1/0/1 × 105; 1/1/0/0 × 85; 0/0/3/0 × 50 |
| IN51 | 89,12 | 677,94 | 4 / 4 | 170 | 1 | 1354 | 0/1/0/0 × 170; 1/0/0/0 × 170; 0/0/1/0 × 135; 0/0/0/1 × 95 |
| 44720 | 89,58 | 672,73 | 3 / 3 | 80 | 5 | 7762 | 2/2/0/1 × 80; 0/0/5/0 × 25; 0/0/0/5 × 1 |
| 54304 | 87,77 | 681,19 | 4 / 4 | 300 | 2 | 1466 | 1/1/0/0 × 300; 0/0/1/1 × 150; 1/0/1/0 × 40; 0/0/1/0 × 25 |
| PPJ-QJM-002-100CT | 86,74 | 689,93 | 2 / 2 | 120 | 7 | 4949 | 2/2/2/1 × 120; 0/2/0/3 × 25 |
| 228 | 86,48 | 693,34 | 3 / 3 | 190 | 3 | 3171 | 1/1/1/0 × 190; 1/1/0/1 × 55; 0/0/0/3 × 25 |
| 232161 | 86,44 | 693,04 | 3 / 3 | 195 | 4 | 2083 | 2/1/0/1 × 195; 1/2/1/0 × 95; 0/0/2/0 × 85 |
| V3207-BLUE | 86,35 | 695,39 | 3 / 3 | 280 | 2 | 1319 | 0/1/0/1 × 280; 0/0/2/0 × 160; 2/0/0/0 × 100 |
| 9968 | 83,58 | 781,90 | 2 / 2 | 190 | 4 | 3669 | 1/1/1/1 × 190; 0/2/2/0 × 25 |

## 6. So với Giai đoạn 1

Chế độ tự do, cùng 45 giây, 4 luồng, 3 hạt giống.

| Bộ | GĐ 1 (%) | GĐ 2 (%) | Chênh | Độ lệch hạt giống GĐ 1 | Độ lệch hạt giống GĐ 2 |
|---|---|---|---|---|---|
| dev3-105-pcs | 94,92 | 94,98 | +0,06 | 0,67 | 0,50 |
| Z80252 | 90,39 | 90,54 | +0,15 | 0,79 | 0,15 |
| 282626 | 89,41 | 90,01 | +0,60 | 0,50 | 0,64 |
| IN51 | 89,28 | 89,07 | -0,22 | 1,00 | 0,16 |
| 44720 | 88,62 | 88,94 | +0,32 | 0,42 | 1,08 |
| 54304 | 86,59 | 87,25 | +0,66 | 1,60 | 1,18 |
| PPJ-QJM-002-100CT | 87,48 | 86,49 | -0,99 | 0,63 | 0,50 |
| 228 | 84,99 | 86,16 | +1,18 | 0,54 | 0,62 |
| 232161 | 86,14 | 86,16 | +0,03 | 0,66 | 0,73 |
| V3207-BLUE | 85,60 | 86,05 | +0,45 | 0,89 | 0,69 |
| 9968 | 84,09 | 83,25 | -0,84 | 1,08 | 0,63 |
| **Chung** | 87,23 | 87,35 | +0,12 | 0,15 | 0,41 |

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

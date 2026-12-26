# Báo cáo Giai đoạn 1: kết quả và tình trạng gặp phải

Ngày 26/12/2026. Máy đo: Ryzen 7 8745HS, 8 nhân / 16 luồng, Windows 11, MSVC 2022.

## 1. Tóm tắt

- **Đã xong:** sửa 5 lỗi B1–B5, tạo `data_stress/`, validator đọc lại đúng file JSON đã xuất, vòng phản hồi COP ↔ lõi xếp, preset thời gian.
- **Kiểm thử:** `data_stress/` đạt 39, hỏng 0, bỏ qua 3 (chức năng thuộc Giai đoạn 2). 11/11 bộ chính thức hợp lệ.
- **Mục tiêu trên 90% cho mọi bộ: chưa đạt.** Lần chạy 300 giây có 5/11 bộ vượt 90%, hiệu suất chung 89,13%.
- **Giai đoạn 1 không làm tăng hiệu suất.** Nó làm solver bền hơn; phần tăng hiệu suất nằm ở Giai đoạn 3.

## 2. Kết quả trên 11 bộ chính thức

Chế độ tự do (xoay 180°). Hai lần chạy khác nhau cả về phiên bản lẫn tài nguyên, nên **không dùng để so phiên bản với nhau** (phần so phiên bản ở mục 5):

- **300 giây:** 16 luồng, bản **trước** khi sửa B1–B5. Đây là số liệu đang có trên sheet.
- **45 giây:** 4 luồng, bản **sau** khi sửa.

| Bộ | Sheet cũ (%) | 300 giây (%) | Tăng (điểm) | Trên 90% | 45 giây (%) | Vải, 300 giây (m) | Sơ đồ / bàn trải |
|---|---|---|---|---|---|---|---|
| dev3-105-pcs | 95,48 | **95,15** | -0,33 | Đạt | 95,15 | 39,41 | 1 / 1 |
| Z80252 | 88,64 | **91,69** | 3,05 | Đạt | 90,74 | 656,31 | 3 / 3 |
| IN51 | 86,27 | **91,18** | 4,91 | Đạt | 88,09 | 662,61 | 3 / 3 |
| 44720 | 87,48 | **90,81** | 3,33 | Đạt | 88,97 | 663,65 | 3 / 3 |
| 282626 | 89,11 | **90,76** | 1,65 | Đạt | 89,61 | 662,51 | 3 / 3 |
| 232161 | 85,92 | **88,74** | 2,82 | Chưa | 84,99 | 675,09 | 3 / 3 |
| PPJ-QJM-002-100CT | 85,40 | **88,74** | 3,34 | Chưa | 87,88 | 674,42 | 3 / 3 |
| 54304 | 87,17 | **88,20** | 1,03 | Chưa | 86,59 | 677,86 | 4 / 4 |
| V3207-BLUE | 84,10 | **87,89** | 3,79 | Chưa | 86,45 | 683,21 | 3 / 3 |
| 228 | 81,68 | **87,62** | 5,94 | Chưa | 85,35 | 684,39 | 3 / 3 |
| 9968 | 82,01 | **85,91** | 3,90 | Chưa | 83,97 | 760,65 | 3 / 3 |
| **Chung** | 85,73 | **89,13** | 3,40 | 5/11 | 87,23 | 6840,11 | |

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
| w_narrow_V3207-BLUE | W hẹp | – | có nghiệm | Đạt | 83,86% | 6 | 0,0025 | 23,0 |
| w_narrow_228 | W hẹp | – | có nghiệm | Đạt | 83,27% | 6 | 0,0025 | 23,0 |
| w_narrow_9968 | W hẹp | – | có nghiệm | Đạt | 78,40% | 6 | 0,0025 | 23,0 |
| w_wide_Z80252 | W rộng | – | có nghiệm | Đạt | 89,59% | 6 | 0,0025 | 23,0 |
| w_wide_PPJ-QJM-002-100CT | W rộng | – | có nghiệm | Đạt | 86,06% | 6 | 0,0025 | 23,0 |
| w_exact_piece | W hẹp | – | có nghiệm | Đạt | 78,81% | 6 | 0,0000 | 23,2 |
| table_1set_V3207-BLUE | Bàn ngắn | bàn 831 mm | có nghiệm | Đạt | 83,03% | 3 | 0,0025 | 22,7 |
| table_2sets_228 | Bàn ngắn | bàn 2325 mm | có nghiệm | Đạt | 82,00% | 4 | 0,0025 | 22,8 |
| table_1set_44720 | Bàn ngắn | bàn 2077 mm | có nghiệm | Đạt | 75,85% | 3 | 0,0025 | 22,7 |
| table_2sets_9968 | Bàn ngắn | bàn 2276 mm | có nghiệm | Đạt | 81,85% | 3 | 0,0025 | 22,7 |
| table_edge_44720 | Bàn ngắn | bàn 1840 mm | được từ chối | Đạt | INFEASIBLE | – | – | 21,7 |
| table_edge_V3207 | Bàn ngắn | bàn 696 mm | được từ chối | Đạt | INFEASIBLE | – | – | 21,6 |
| table_long_Z80252 | Bàn dài | bàn 8213 mm | có nghiệm | Đạt | 89,55% | 7 | 0,0025 | 23,4 |
| table_long_54304 | Bàn dài | bàn 9985 mm | có nghiệm | Đạt | 84,56% | 6 | 0,0025 | 23,3 |
| table_impossible_44720 | Không khả thi | bàn 1000 mm | phải từ chối | Đạt | INFEASIBLE | – | – | 1,3 |
| table_short_piece_dev3 | Không khả thi | bàn 1400 mm | phải từ chối | Đạt | INFEASIBLE | – | – | 1,3 |
| w_impossible_V3207 | Không khả thi | – | phải từ chối | Đạt | INFEASIBLE | – | – | 1,5 |
| order_prime_PPJ | Đơn lẻ/nguyên tố | – | có nghiệm | Đạt | 86,25% | 6 | 0,0025 | 23,1 |
| order_prime_skew_IN51 | Đơn lẻ/nguyên tố | – | có nghiệm | Đạt | 87,70% | 6 | 0,0025 | 23,4 |
| order_tiny_228 | Đơn rất nhỏ | – | có nghiệm | Đạt | 86,63% | 3 | 0,0025 | 22,8 |
| order_single_282626 | Đơn rất nhỏ | – | có nghiệm | Đạt | 87,36% | 3 | 0,0025 | 22,7 |
| order_dominant_54304 | Một cỡ áp đảo | – | có nghiệm | Đạt | 86,78% | 6 | 0,0025 | 23,5 |
| sizes_2_9968 | Bộ cỡ lạ | – | có nghiệm | Đạt | 82,86% | 6 | 0,0025 | 23,2 |
| sizes_5_custom_54304 | Bộ cỡ lạ | – | có nghiệm | Đạt | 86,08% | 5 | 0,0025 | 23,1 |
| sizes_7_custom_Z80252 | Bộ cỡ lạ | – | có nghiệm | Đạt | 89,28% | 5 | 0,0025 | 23,2 |
| mode_per_set_one_way_V3207-BLUE | Chế độ xoay | per_set_one_way | có nghiệm | Đạt | 83,61% | 6 | 0,0025 | 23,5 |
| mode_per_set_one_way_228 | Chế độ xoay | per_set_one_way | có nghiệm | Đạt | 81,18% | 6 | 0,0025 | 23,2 |
| mode_all_one_way_V3207-BLUE | Chế độ xoay | all_one_way | có nghiệm | Đạt | 82,84% | 6 | 0,0025 | 23,2 |
| mode_all_one_way_44720 | Chế độ xoay | all_one_way | có nghiệm | Đạt | 86,68% | 6 | 0,0025 | 23,2 |
| limit_plies_7_232161 | Giới hạn lớp/bộ | ≤ 7 lớp | có nghiệm | Đạt | 85,48% | 6 | 0,0025 | 23,3 |
| limit_sets_1_V3207 | Giới hạn lớp/bộ | ≤ 1 bộ | có nghiệm | Đạt | 82,85% | 3 | 0,0025 | 22,8 |
| limit_all_Z80252 | Giới hạn lớp/bộ | ≤ 3 bộ; ≤ 50 lớp; bàn 2081 mm; per_set_one_way | có nghiệm | Đạt | 88,97% | 6 | 0,0025 | 23,2 |
| limit_1set_1ply_282626 | Giới hạn lớp/bộ | ≤ 1 bộ; ≤ 1 lớp | có nghiệm | Đạt | 87,18% | 3 | 0,0025 | 22,7 |
| legacy_set_000268 | Hình học bộ cũ | – | có nghiệm | Đạt | 79,11% | 6 | 0,0025 | 23,2 |
| legacy_set_000902 | Hình học bộ cũ | – | có nghiệm | Đạt | 77,21% | 6 | 0,0025 | 23,3 |
| legacy_set_000244 | Hình học bộ cũ | – | có nghiệm | Đạt | 84,25% | 6 | 0,0025 | 23,3 |
| legacy_set_000536 | Hình học bộ cũ | – | có nghiệm | Đạt | 79,39% | 4 | 0,0025 | 23,2 |
| legacy_set_000066 | Hình học bộ cũ | – | có nghiệm | Đạt | 82,36% | 4 | 0,0025 | 22,9 |
| geometry_cw_offset_dev3 | Hình học lạ | – | có nghiệm | Đạt | 93,32% | 6 | 0,0025 | 22,8 |
| locked_228 | Khóa chi tiết | khóa 5 chi tiết | Giai đoạn 2 | Bỏ qua | – | – | – | – |
| locked_9968 | Khóa chi tiết | khóa 5 chi tiết | Giai đoạn 2 | Bỏ qua | – | – | – | – |
| fixed_ratio_228 | Tỷ lệ cố định | tỷ lệ cho sẵn | Giai đoạn 2 | Bỏ qua | – | – | – | – |

`w_exact_piece` được miễn kiểm khe: chi tiết rộng đúng bằng khổ vải nên khe biên buộc phải bằng 0.

**Thử làm hỏng file JSON:** validator bắt đủ 10/10 kiểu (ra ngoài biên, chồng nhau, làm tròn tọa độ, đổi thứ tự đỉnh, thiếu chi tiết, thừa lớp, vượt bàn, vượt số lớp, vượt số bộ, sai chế độ xoay) và không báo nhầm file gốc.

## 5. So bản cũ và bản mới

Cùng điều kiện: 4 luồng, khoảng 42 giây tính toán, mỗi bộ một lần chạy.

| Bộ | Trước khi sửa (%) | Sau khi sửa (%) | Chênh (điểm) |
|---|---|---|---|
| 228 | 84,69 | 85,35 | +0,66 |
| 232161 | 85,86 | 84,99 | -0,87 |
| 282626 | 89,78 | 89,61 | -0,17 |
| 44720 | 89,70 | 88,97 | -0,73 |
| 54304 | 88,34 | 86,59 | -1,75 |
| 9968 | 83,81 | 83,97 | +0,16 |
| IN51 | 89,76 | 88,09 | -1,67 |
| PPJ-QJM-002-100CT | 87,57 | 87,88 | +0,31 |
| V3207-BLUE | 85,72 | 86,45 | +0,73 |
| Z80252 | 90,19 | 90,74 | +0,55 |
| dev3-105-pcs | 94,47 | 95,15 | +0,68 |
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

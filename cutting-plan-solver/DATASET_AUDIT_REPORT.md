# DATASET_AUDIT_REPORT: Bước 0 theo spec (1)

Trạng thái: **chờ duyệt trước khi sửa solver** (spec mục 4, Bước 0). Chưa thay đổi gì trong `solver/`, dataset giữ nguyên.
Chạy lại: `python scripts/audit_datasets.py` (khoảng 2 giây, chỉ đọc). Số liệu từng file: `scripts/audit.json`.

## 1. Tổng quan dữ liệu

| | Chung kết | Cũ (ITHackathon) |
|---|---|---|
| Số file | 11 | 1000 |
| Schema | `W, order, pieces{id,size,quantity,vertices}` | `L, W, pieces{id,quantity,vertices}` |
| Khổ vải W (mm) | 1390 hoặc 1500 | luôn 1500 |
| Số chi tiết mỗi bộ | 4 đến 23 (giữa: 20) | 9 đến 40 (giữa: 25) |
| Số đỉnh nhiều nhất | 119 | 96 |
| Dài 1 bộ, L_1set (mm) | 446 đến 1447 | 168 đến 1125 |
| Chi tiết rộng nhất / W | 0,27 đến 0,84 | 0,09 đến 0,35 |
| Solidity thấp nhất | 0,63 | 0,42 |
| Chiều đỉnh | tất cả ngược chiều kim đồng hồ | tất cả ngược chiều kim đồng hồ |

**Quy tắc chuyển đổi bộ cũ:** không có `order` và `size`, nên gán một cỡ giả và số lượng tự chọn. Luật của bộ cũ cũng khác: tấm vải cố định 6000 × 1500, xoay tự do, khe hở tối thiểu 1 mm. Vì vậy bộ cũ chỉ dùng để thử hình học, **không so được hiệu suất** với bộ chung kết.

## 2. Tần suất rủi ro

| Nhãn | Chung kết (11) | Cũ (1000) | Nhận xét |
|---|---|---|---|
| R1_TIGHT_TABLE | 6 | 4 | L_1set hoặc chi tiết dài ≥ 1000 mm |
| R2_EXTREME_W | 4 | 377 | chung kết: chi tiết rất rộng; cũ: chi tiết rất nhỏ |
| R3_HIGH_SCALE_PRECISION | 11 | 999 | ngưỡng 60 đỉnh của spec quá dễ dính, không giúp phân loại |
| R4_TRICKY_ORDER | 1 (dev3, một cỡ) | không có order | **không file nào có số lượng nguyên tố** |
| R5_WEIGHT_IMBALANCE | **0** | không có order | phải tự sinh |
| R6_DYNAMIC_SCHEMA | **0** | 1000 | **không file nào có tên cỡ lạ** |
| NEW_INVALID_POLY | 0 | 473 | chỉ là cạnh dưới 0,1 mm; không có tự cắt, đỉnh trùng hay diện tích 0 |
| NEW_DEEP_CONCAVITY | 0 | 312 | |
| NEW_SPAGHETTI_ASPECT | 10 | 530 | |
| NEW_AREA_DISPERSION | 9 | 944 | lớn nhất gấp 452 lần nhỏ nhất |
| NEW_ROTATION_ASYMMETRY | 10 | 999 | |
| NEW_MIRROR_PAIRS | 10 | 29 | |
| NEW_COORDINATE_ANOMALY | 0 | 0 | không có tọa độ âm, lệch gốc hay trùng id |

**Kết luận chính:** các rủi ro ẩn mà spec lo nhất (số nguyên tố, cỡ lạ, một cỡ áp đảo, W khác thường, bàn ngắn) gần như **không có trong dữ liệu được cấp**. Bắt buộc phải có bộ `data_stress/`.

## 3. Bộ chẩn đoán

| File | Nguồn | Chi tiết/bộ | Đỉnh max | L_1set | dy/W | Solidity min | Tỷ lệ cạnh max | Chênh diện tích | Cạnh min | Lý do chọn |
|---|---|---|---|---|---|---|---|---|---|---|
| V3207-BLUE | final | 18 | 75 | 690 | 0.84 | 0.68 | 33 | 32 | 0.879 | final, hardest; worst R2_EXTREME_W |
| 228 | final | 22 | 68 | 948 | 0.74 | 0.88 | 26 | 206 | 0.583 | final, hardest |
| 9968 | final | 20 | 94 | 950 | 0.39 | 0.67 | 19 | 166 | 0.442 | final, hardest; worst NEW_MIRROR_PAIRS |
| 232161 | final | 18 | 89 | 583 | 0.66 | 0.84 | 27 | 182 | 0.475 | final, hardest |
| set_000268 | legacy | 26 | 89 | 389 | 0.26 | 0.42 | 5 | 59 | 0.923 | legacy, hardest |
| set_000339 | legacy | 14 | 96 | 229 | 0.21 | 0.42 | 6 | 242 | 0.537 | legacy, hardest |
| set_000768 | legacy | 26 | 96 | 389 | 0.25 | 0.42 | 6 | 351 | 0.189 | legacy, hardest |
| set_000450 | legacy | 17 | 96 | 206 | 0.22 | 0.42 | 11 | 52 | 0.527 | legacy, hardest |
| 44720 | final | 19 | 98 | 1447 | 0.75 | 0.63 | 35 | 452 | 0.246 | worst R1_TIGHT_TABLE; worst R2_EXTREME_W; worst NEW_SPAGHETTI_ASPECT; worst NEW_AREA_DISPERSION |
| IN51 | final | 23 | 119 | 1351 | 0.52 | 0.91 | 23 | 123 | 0.453 | worst R1_TIGHT_TABLE |
| set_000536 | legacy | 37 | 89 | 1076 | 0.14 | 0.83 | 3 | 54 | 0.183 | worst R3_HIGH_SCALE_PRECISION |
| dev3-105-pcs | final | 4 | 23 | 446 | 0.32 | 0.94 | 36 | 13 | 0.998 | worst R4_TRICKY_ORDER; worst NEW_SPAGHETTI_ASPECT |
| set_000015 | legacy | 40 | 81 | 588 | 0.28 | 0.83 | 22 | 366 | 0.590 | worst R6_DYNAMIC_SCHEMA |
| set_000066 | legacy | 40 | 96 | 441 | 0.21 | 0.42 | 6 | 315 | 0.076 | worst R6_DYNAMIC_SCHEMA |
| set_000244 | legacy | 28 | 89 | 270 | 0.11 | 0.86 | 10 | 214 | 0.056 | worst NEW_INVALID_POLY |
| set_000166 | legacy | 30 | 81 | 211 | 0.12 | 0.90 | 10 | 209 | 0.056 | worst NEW_INVALID_POLY |
| set_000902 | legacy | 28 | 96 | 394 | 0.23 | 0.42 | 19 | 375 | 0.295 | worst NEW_DEEP_CONCAVITY |

R4 mới có 1 ví dụ và R5 chưa có ví dụ nào, sẽ bù bằng `data_stress/`.

## 4. Chi tiết các nhãn NEW

- **Cạnh siêu ngắn** (nhỏ nhất 0,056 mm): lõi C++ gộp bớt đỉnh theo hướng nở ra ngoài, và luôn xuất đỉnh gốc. Không cần sửa dữ liệu.
- **Hốc lõm sâu** (solidity 0,42, xem `audit_svgs/set_000902.svg`): chỉ có ở bộ cũ. Solver xếp được set_000268, kết quả hợp lệ.
- **Dải dài** (tỷ lệ tới 36): là thắt lưng, nẹp; phân bố trên lưới không gian sẽ không đều.
- **Chênh lệch diện tích** (tới 452 lần): hợp với cách xếp chi tiết lớn trước, rồi lấp chi tiết nhỏ.
- **Cặp trái/phải**: có ở 10/11 bộ chung kết, gồm cả tên không có đuôi `-DX` (`FL~FR`, `WB1~WB2`). Phải nhận diện bằng hình học, không dựa vào tên.

## 5. Lỗi và thiếu sót của solver hiện tại

Thử bằng 12 cấu hình khó (4 luồng, 40 đến 45 giây).

### 5.1 Lỗi đã xác nhận

| # | Lỗi | Bằng chứng | Nguyên nhân gốc | Cách sửa |
|---|---|---|---|---|
| B1 | **Chi tiết nằm ngoài vải** | đơn S=1, L=2: một phương án phụ có `WB` ở y = -498 mm; lặp lại 4/4 lần | trọng số GLS nhân dồn tới tràn (đo được 1,3e30), nước đi mặc định đưa chi tiết về (0,0); bước kiểm tra trong lõi không xét biên | chặn trần và chuẩn hóa trọng số, không nhận nước đi rỗng, kiểm tra biên trong `verify()` |
| B2 | **Văng lỗi khi bàn quá ngắn** | 44720 với bàn 1000 mm; V3207 với 620 và 700 mm | có sơ đồ chưa có nghiệm nhưng vẫn ghi ra; `max_table_length` không được truyền vào lõi | Feasibility-First, trả `INFEASIBLE`, no-good cut |
| B3 | Bỏ phí thời gian khi có giới hạn bàn | cho 45 giây chỉ dùng 20,6 giây | giữ sẵn nửa thời gian cho lần lập lại | vòng phản hồi COP ↔ lõi |
| B4 | Ít hơn 3 phương án khi giới hạn chặt | V3207 bàn 760 mm và trường hợp tối đa 1 bộ/sơ đồ: chỉ 1 phương án | bộ sinh phương án hết lựa chọn | tạo phương án khác nhau bằng cách chia sơ đồ/bàn trải |
| B5 | Khe an toàn không đạt 0,002 mm | 11 kết quả đã nộp: khe giữa hai chi tiết 0 đến 0,0002 mm, cách biên 0,0009 mm | vị trí lưu bằng `float`, bước nhảy ở x = 10 m là 0,00098 mm | vị trí tuyệt đối dùng `double`, khe 0,002 mm |

B5 **không** làm kết quả cũ sai: cả 11 bộ vẫn nằm trong dung sai 0,01 mm của ban tổ chức. B1 và B2 chỉ gặp ở ca thử, không có trong 11 kết quả đã nộp.

### 5.2 Phần spec yêu cầu nhưng chưa có

| Nhóm | Còn thiếu |
|---|---|
| Chức năng đề thi | `locked_placements` (khóa và xếp lại), `fixed_ratios`, góc riêng từng chi tiết |
| Lõi xếp | Set-Flip cho `per_set_one_way` (hiện gán cứng xen kẽ 0/180), Gravity Compaction, Pairwise Clustering khi vải hẹp, Fast BLF Proxy |
| COP | no-good cut + loại trội, chặn dưới L_min, cache sơ đồ; bỏ hằng số cứng `U_INF`, `END_LOSS`, 140 chi tiết |
| AI | mô hình chuẩn hóa theo W, cổng OOD, script huấn luyện |
| Kiểm thử | `data_stress/`, kiểm tra đúng file JSON đã ghi, SVG có mã chi tiết và màu theo bộ |

### 5.3 Đã chạy đúng

5 cỡ tên lạ (`36`, `44 slim`) với số nguyên tố, vải hẹp 1260 mm, vải rộng 2100 mm, bộ cũ đã chuyển đổi, giới hạn số lớp, giới hạn số bộ, cả ba chế độ xoay: phương án chính đều hợp lệ.

## 6. Đề xuất thực hiện

1. **Sửa B1 đến B5**, thêm `data_stress/`, validator đọc lại JSON.
2. **Chức năng đề thi:** khóa chi tiết, tỷ lệ cố định, góc riêng, Feasibility-First, no-good cut.
3. **Hiệu suất:** ghép cặp trái/phải, Set-Flip, dồn vải, ước lượng hằng số từ dữ liệu.
4. **AI:** bộ chấm điểm nhỏ kèm cổng OOD, mặc định dùng BLF.
5. **Chạy lại** 11 bộ (khoảng 55 phút), bộ chẩn đoán và `data_stress/`, rồi cập nhật sheet.

Thư mục: giữ `solver/core` (C++20, MSVC `/O2 /arch:AVX2`, gọi qua file tạm), thêm `solver/api.py`, `solver/guidance.py`, `scripts/generate_stress_tests.py`, `data_stress/`.

### Ba điểm tôi đề nghị làm khác spec

- **Lưới không gian:** hiện lõi quét hộp bao bằng AVX2. Với khoảng 140 chi tiết, lưới chưa chắc nhanh hơn. Đề nghị đo trước, chỉ thay khi có lợi.
- **`double` toàn bộ:** chỉ cần `double` cho vị trí tuyệt đối; bảng NFP tra theo khoảng cách tương đối có thể giữ `float`.
- **"Sơ đồ rộng hơn thì hiệu suất cao hơn":** đo trên 228, cùng 200 giây và 8 luồng, 6 bộ/sơ đồ đạt 87,78% còn 13 bộ chỉ 84,87%. Đề nghị để các phương án đua nhau thay vì mặc định sơ đồ lớn.

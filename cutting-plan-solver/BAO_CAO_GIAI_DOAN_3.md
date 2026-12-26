# Báo cáo Giai đoạn 3: tối ưu hiệu suất

Ngày 27/12/2026. Thuật toán: **TesseraX Sparrow-NFP v2**, commit `dd59194`, nhánh `fe2-chatbot`, thư mục `cutting-plan-solver/solver`.

## 1. Tóm tắt

- **Hiệu suất chung 11 bộ: 89,34%** (+0,21 điểm so với lần chạy 300 giây trước), 5/11 bộ từ 90%.
- **Mục tiêu 90,5–91% và 90% cho mọi bộ: chưa đạt.** Muốn hiệu suất chung đạt 90% cần giảm thêm 50,4 m vải.
- **Không biến thể nào của Giai đoạn 3 qua cổng ablation.** Bản chốt là solver Giai đoạn 2 kèm một bản vá lỗi.
- **Mức tăng lần này đến từ chạy lâu và nhiều hạt giống**, không phải từ thuật toán mới.
- **Kiểm thử bản chốt:** 42/42 ca `data_stress/`, 15/15 test API.

## 2. Kết quả 11 bộ

Chế độ tự do 180°, 300 giây mỗi lần, dùng toàn bộ luồng của máy, từng bộ một. Mọi file kết quả đã được kiểm tra lại bằng validator.

| Bộ | Sheet ban đầu (%) | 300 giây cũ (%) | Tốt nhất (%) | Trung bình một lần chạy (%) | Thấp nhất–cao nhất | Số lần | Từ 90% | Vải (m) |
|---|---|---|---|---|---|---|---|---|
| dev3-105-pcs (cũ) | 95,48 | 95,15 | **95,15** | 95,15 | 95,15–95,15 | 1 | Đạt | 39,41 |
| Z80252 (cũ) | 88,64 | 91,69 | **91,69** | – | – | 0 | Đạt | 656,31 |
| IN51 (cũ) | 86,27 | 91,18 | **91,18** | 90,99 | 90,99–90,99 | 1 | Đạt | 662,61 |
| 282626 | 89,11 | 90,76 | **91,11** | 91,11 | 91,11–91,11 | 1 | Đạt | 660,02 |
| 44720 (cũ) | 87,48 | 90,81 | **90,81** | 90,14 | 90,14–90,14 | 1 | Đạt | 663,65 |
| 54304 | 87,17 | 88,20 | **89,89** | 89,45 | 89,00–89,89 | 3 | Chưa | 665,07 |
| 232161 (cũ) | 85,92 | 88,74 | **88,74** | 88,40 | 88,32–88,55 | 3 | Chưa | 675,09 |
| PPJ-QJM-002-100CT (cũ) | 85,40 | 88,74 | **88,74** | – | – | 0 | Chưa | 674,42 |
| V3207-BLUE | 84,10 | 87,89 | **87,98** | 87,98 | 87,98–87,98 | 1 | Chưa | 682,53 |
| 228 (cũ) | 81,68 | 87,62 | **87,62** | 87,46 | 87,46–87,46 | 1 | Chưa | 684,39 |
| 9968 (cũ) | 82,01 | 85,91 | **85,91** | – | – | 0 | Chưa | 760,65 |
| **Chung** | 85,73 | 89,13 | **89,34** | 89,16 | | 12 | 5/11 | 6824,16 |

**Cách đọc**
- Cột "Tốt nhất" lấy kết quả hợp lệ cao nhất trong nhiều lần chạy. **Một lần chạy trên dữ liệu mới nên kỳ vọng ở mức "Trung bình một lần chạy"**, với điều kiện cũng chạy 300 giây trên máy tương đương.
- Chữ "(cũ)" nghĩa là lần chạy 300 giây trước vẫn cho kết quả tốt nhất, nên giữ lại. Khe của các kết quả cũ chỉ 0–0,0002 mm, vẫn trong dung sai 0,01 mm của đề.
- 9968, PPJ và Z80252 không chạy lại trong đợt này (số lần = 0): Máy 3 làm bằng thuật toán khác và sẽ báo cáo sau.
- Đợt chạy sâu dừng sớm lúc 03:33 theo yêu cầu, nên nhiều bộ mới có 1 lần chạy.
- Còn dưới 90%: 54304 (89,89%), 232161 (cũ) (88,74%), PPJ-QJM-002-100CT (cũ) (88,74%), V3207-BLUE (87,98%), 228 (cũ) (87,62%), 9968 (cũ) (85,91%).
- Số lần chạy bị lỗi: 0.

### Kế hoạch cắt tốt nhất

| Bộ | Sơ đồ / bàn trải | Số bộ từng cỡ × số lớp | Dài từng sơ đồ (m) |
|---|---|---|---|
| dev3-105-pcs (cũ) | 1 / 1 | 15 × 7l | 5,63 |
| Z80252 (cũ) | 3 / 3 | 2/2/1/1 × 185l; 0/0/5/1 × 15l; 0/0/6/0 × 5l | 3,17, 3,47, 3,47 |
| IN51 (cũ) | 3 / 3 | 1/1/0/0 × 170l; 0/0/1/1 × 95l; 0/0/2/0 × 20l | 2,16, 2,58, 2,48 |
| 282626 | 3 / 3 | 2/2/0/1 × 95l; 0/0/5/0 × 30l; 0/0/0/5 × 2l | 5,11, 5,41, 6,00 |
| 44720 (cũ) | 3 / 3 | 2/2/0/1 × 80l; 0/0/5/0 × 25l; 0/0/0/5 × 1l | 6,17, 6,52, 7,17 |
| 54304 | 3 / 3 | 2/0/1/0 × 170l; 0/2/0/1 × 150l; 0/0/3/0 × 15l | 1,94, 2,03, 2,12 |
| 232161 (cũ) | 3 / 3 | 2/2/1/1 × 190l; 3/0/2/0 × 35l; 0/1/1/1 × 5l | 3,05, 2,49, 1,69 |
| PPJ-QJM-002-100CT (cũ) | 3 / 3 | 1/2/2/1 × 120l; 1/2/0/3 × 25l; 5/0/0/0 × 19l | 4,21, 4,28, 3,27 |
| V3207-BLUE | 3 / 3 | 0/1/0/1 × 280l; 1/0/1/0 × 200l; 0/0/2/0 × 60l | 1,29, 1,22, 1,29 |
| 228 (cũ) | 3 / 3 | 1/1/1/0 × 190l; 1/1/0/1 × 55l; 0/0/0/3 × 25l | 2,45, 2,58, 3,10 |
| 9968 (cũ) | 3 / 3 | 1/0/1/1 × 190l; 0/3/0/0 × 80l; 0/0/2/0 × 25l | 2,69, 2,53, 1,87 |

## 3. Mục 1: kiểm toán hao hụt hình học

Phần diện tích bị phình do gộp đỉnh nở ra ngoài, theo trọng số đơn hàng:

| Bộ | Gộp 0,1 mm (Giai đoạn 2) | Gộp 0,05 mm |
|---|---|---|
| 9968 | 0,0140% | 0,0033% |
| V3207-BLUE | 0,0119% | 0,0020% |
| Z80252 | 0,0088% | 0,0004% |
| 232161 | 0,0086% | 0,0039% |
| 54304 | 0,0065% | 0,0013% |
| IN51 | 0,0056% | 0,0017% |
| 44720 | 0,0048% | 0,0020% |
| 228 | 0,0037% | 0,0007% |
| 282626 | 0,0034% | 0,0009% |
| PPJ-QJM-002 | 0,0024% | 0,0013% |
| dev3 | 0,0002% | 0,0002% |

**Giả thuyết hao hụt hình học bị bác bỏ.** Loại bỏ hết phần phình cũng chỉ được khoảng 0,01 điểm, nên không làm pha "Zero-Inflation Final Polish".

## 4. Bảng ablation

Tỷ lệ cỡ cố định, 45 giây, toàn bộ luồng, từng bộ một, 3 hạt giống. Mỗi biến thể chỉ so với mốc đo trên cùng máy. Quy tắc giữ: mức tăng phải lớn hơn 2 lần sai số chuẩn.

| Biến thể | Máy | Chênh (điểm %) | Số cặp so | Kết luận |
|---|---|---|---|---|
| Mục 1: siết sai số nở 0,05 mm, khe 0,0008 mm, chia đôi trọng số GLS | 1 | +0,05 ± 0,13 | 21 | Không rõ, không gộp |
| Mục 3: Ruin & Recreate 4–8 mảnh | 1 | −0,11 ± 0,12 | 21 | Không rõ, không gộp |
| Mục 3: hoán đổi cùng chi tiết khác cỡ | 1 | +0,06 ± 0,12 | 21 | Không rõ, không gộp |
| Mục 2c: ép dải dài sát biên | 1 | +0,06 ± 0,13 | 21 | Không rõ, không gộp |
| Mục 2: mô hình đảo 4 chiến lược, có di cư | 2 | +0,01 ± 0,14 | 21 | Không rõ, không gộp |
| Bổ sung: các luồng đuổi theo bố cục tốt nhất | 2 | −0,17 ± 0,19 | 21 | Không rõ, không gộp |
| Mô hình đảo kèm đuổi theo | 2 | +0,11 ± 0,15 | 21 | Không rõ, không gộp |
| Mục 2b: Major-First 2 pha toàn luồng (3 bộ) | 3 | +0,07 ± 0,17 | 9 | Không rõ, không gộp |
| Mục 3: Set-Flip, chế độ mỗi bộ 1 chiều | 3 | −0,36 ± 0,14 | 21 | Giảm rõ, loại |

Mục 4, chọn tỷ lệ cỡ bằng đo thật kết hợp sinh cột MILP, đo trên cả đơn hàng (Máy 1):

| Cấu hình | Chênh (điểm %) | Số cặp so | Kết luận |
|---|---|---|---|
| 45 giây, đo chiếm 35% thời gian | −0,56 ± 0,11 | 14 | Giảm rõ, loại |
| 180 giây, đo tối đa 12% thời gian | −0,29 ± 0,12 | 4 | Giảm rõ, loại |

### Chi tiết Máy 1 (%)

| Bộ | gd2 | m1 | m1+ruin | m1+xswap | m1+strips |
|---|---|---|---|---|---|
| 9968 | 84,99 | 85,23 | 84,73 | 85,18 | 85,09 |
| 228 | 86,22 | 85,56 | 85,67 | 85,78 | 85,54 |
| V3207-BLUE | 85,78 | 86,42 | 86,46 | 86,67 | 86,91 |
| 54304 | 87,91 | 88,01 | 87,65 | 88,17 | 87,83 |
| PPJ-QJM-002-100CT | 88,71 | 88,35 | 88,62 | 88,38 | 88,59 |
| 232161 | 87,25 | 87,61 | 87,24 | 87,44 | 87,65 |
| dev3-105-pcs | 95,15 | 95,15 | 95,15 | 95,15 | 95,15 |

### Chi tiết Máy 2 (%)

| Bộ | m1 | m1+chase | m1+islands | m1+islands+chase |
|---|---|---|---|---|
| 9968 | 84,96 | 85,16 | 84,88 | 85,14 |
| 228 | 85,97 | 85,97 | 86,16 | 86,48 |
| V3207-BLUE | 86,47 | 86,13 | 86,86 | 86,40 |
| 54304 | 88,23 | 87,71 | 87,93 | 88,46 |
| PPJ-QJM-002-100CT | 88,83 | 88,59 | 89,01 | 89,18 |
| 232161 | 88,02 | 87,74 | 87,74 | 87,72 |
| dev3-105-pcs | 95,15 | 95,15 | 95,15 | 95,03 |

## 5. Nhận định

- **Lõi xếp đã gần mức mà dạng tìm kiếm này đạt được trong 45 giây.** Các toán tử mới đổi đường đi nhưng dừng ở mức gần như nhau.
- **Kết quả khác nhau theo từng bộ.** Ví dụ Major-First tăng 0,47 điểm ở 228 nhưng giảm 0,32 điểm ở 9968. Chọn chiến lược theo hình học của bộ dữ liệu có thể có ích, nhưng cần nhiều phép đo hơn để không khớp nhầm vào nhiễu.
- **Độ nhạy của phép đo có hạn.** Với 21 cặp so, cổng này chỉ phát hiện được mức tăng khoảng 0,25–0,35 điểm trở lên. Biến thể tăng thật 0,1 điểm sẽ bị xếp vào "không rõ".
- **Mục 4 kém đi** nhiều khả năng vì thời gian đo tỷ lệ lấy mất thời gian xếp sơ đồ chính, và các lần đo ngắn chưa đủ chính xác để chọn đúng tỷ lệ. Tôi chưa tách riêng hai nguyên nhân này.

## 6. Khác với yêu cầu ban đầu

- Bản chốt giữ gộp đỉnh 0,1 mm và khe 0,0025 mm. Mức 0,05 mm và 0,0008 mm đã thử, không đem lại hiệu suất, nên tôi giữ khe rộng cho an toàn.
- Chưa làm: pha polish trên đa giác gốc (lý do ở mục 3), trượt theo giao điểm NFP, Gravity Compaction, và lớp AI của Giai đoạn 4.
- Ablation dùng 45 giây thay vì 180–300 giây, để đủ 3 hạt giống trong thời gian cho phép.
- Benchmark 11 bộ được chia trên nhiều máy có CPU khác nhau.
- **Máy 1 có thể đã bị chia CPU.** Lúc 03:39 phát hiện một công cụ khác cũng đang chạy bản solver riêng (`cutting-plan-solver-9968`) trên cùng máy; thư mục đó có từ khoảng 02:36. Vì vậy các số của Máy 1 đo sau mốc này (mục 4 ở 180 giây và đợt chạy sâu) có thể thấp hơn khả năng thật. Các phép ablation đo trước 01:42 không bị ảnh hưởng.

## 7. Sự cố đã gặp

| Sự cố | Xử lý |
|---|---|
| Bản build MinGW g++ trên Windows văng với mã `0xC0000005` (Máy 2) | thêm cờ `-Wa,-muse-unaligned-vector-move`; đã ghi vào README |
| Nếu lõi C++ dừng bất thường, `api.py` văng lỗi khác và che mất nguyên nhân | đã vá trong bản chốt |
| Web bỏ qua solver mới khi có khóa góc chi tiết | đã vá ở nhánh `fix/solver-api`, **cần gộp vào `main`** |

## 8. Việc còn lại

1. Nhận thuật toán và kết quả của Máy 3, kiểm tra bằng cùng validator, rồi quyết định cách kết hợp.
2. Gộp `fix/solver-api` và `cutting-plan-solver/` mới nhất vào `main`.
3. Trên web, dùng API chạy nền với 300 giây khi cần hiệu suất cao. Ở mức 20 giây như hiện tại, hiệu suất thấp hơn bảng trên.
4. Trước khi nộp, mở `/health` trên máy chạy thật và kiểm tra `cps_ready: true`.

Số liệu gốc: `results/deep/`, `results/ablation_may1.json`, `results/ablation_may2.json`, `results/ablation_may3.json`. Nhật ký trên Google Sheet: tab `Best_11_Sparrow_300s`.

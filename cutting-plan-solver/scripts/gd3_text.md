# Báo cáo Giai đoạn 3: tối ưu hiệu suất

Ngày 27/12/2026. Thuật toán: **TesseraX Sparrow-NFP v2**, commit `dd59194`, nhánh `fe2-chatbot`, thư mục `cutting-plan-solver/solver`.

## 1. Tóm tắt

- **Hiệu suất chung 11 bộ: {{TOTAL}}%** ({{DOLD}} điểm so với lần chạy 300 giây trước), {{N90}}/11 bộ từ 90%.
- **Mục tiêu 90,5–91% và 90% cho mọi bộ: chưa đạt.** Muốn hiệu suất chung đạt 90% cần giảm thêm {{NEED90}} m vải.
- **Không biến thể nào của Giai đoạn 3 qua cổng ablation.** Bản chốt là solver Giai đoạn 2 kèm một bản vá lỗi.
- **Mức tăng lần này đến từ chạy lâu và nhiều hạt giống**, không phải từ thuật toán mới.
- **Kiểm thử bản chốt:** 42/42 ca `data_stress/`, 15/15 test API.

## 2. Kết quả 11 bộ

Chế độ tự do 180°, 300 giây mỗi lần, dùng toàn bộ luồng của máy, từng bộ một. Mọi file kết quả đã được kiểm tra lại bằng validator.

| Bộ | Sheet ban đầu (%) | 300 giây cũ (%) | Tốt nhất (%) | Trung bình một lần chạy (%) | Thấp nhất–cao nhất | Số lần | Từ 90% | Vải (m) |
|---|---|---|---|---|---|---|---|---|
{{BEST}}
| **Chung** | 85,73 | 89,13 | **{{TOTAL}}** | {{AVG}} | | {{RUNS}} | {{N90}}/11 | {{FAB}} |

**Cách đọc**
- Cột "Tốt nhất" lấy kết quả hợp lệ cao nhất trong nhiều lần chạy. **Một lần chạy trên dữ liệu mới nên kỳ vọng ở mức "Trung bình một lần chạy"**, với điều kiện cũng chạy 300 giây trên máy tương đương.
- Chữ "(cũ)" nghĩa là lần chạy 300 giây trước vẫn cho kết quả tốt nhất, nên giữ lại. Khe của các kết quả cũ chỉ 0–0,0002 mm, vẫn trong dung sai 0,01 mm của đề.
- 9968, PPJ và Z80252 không chạy lại trong đợt này (số lần = 0): Máy 3 làm bằng thuật toán khác và sẽ báo cáo sau.
- Đợt chạy sâu dừng sớm lúc 03:33 theo yêu cầu, nên nhiều bộ mới có 1 lần chạy.
- Còn dưới 90%: {{BELOW}}.
- Số lần chạy bị lỗi: {{BADRUNS}}.

### Kế hoạch cắt tốt nhất

| Bộ | Sơ đồ / bàn trải | Số bộ từng cỡ × số lớp | Dài từng sơ đồ (m) |
|---|---|---|---|
{{PLANS}}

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
{{ABL}}

Mục 4, chọn tỷ lệ cỡ bằng đo thật kết hợp sinh cột MILP, đo trên cả đơn hàng (Máy 1):

| Cấu hình | Chênh (điểm %) | Số cặp so | Kết luận |
|---|---|---|---|
| 45 giây, đo chiếm 35% thời gian | −0,56 ± 0,11 | 14 | Giảm rõ, loại |
| 180 giây, đo tối đa 12% thời gian | −0,29 ± 0,12 | 4 | Giảm rõ, loại |

### Chi tiết Máy 1 (%)

{{D1}}

### Chi tiết Máy 2 (%)

{{D2}}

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

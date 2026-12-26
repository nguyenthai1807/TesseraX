# Thuyết minh thuật toán: TesseraX Sparrow-NFP v2

Tài liệu cho nhóm thuyết trình trước ban tổ chức IT Hackathon 2026. Số liệu tính đến 27/12/2026.

## 1. Bản nói trong một phút

> Chúng tôi giải hai bài toán lồng nhau. Bài thứ nhất là **lập kế hoạch cắt**: mỗi sơ đồ chứa bao nhiêu bộ của từng cỡ, trải bao nhiêu lớp, sao cho cắt đúng 100% đơn hàng. Bài thứ hai là **giác sơ đồ**: xếp các chi tiết sát nhau nhất.
>
> Điểm khác biệt là hai bài này trao đổi với nhau. Máy lập nhiều kế hoạch, giác thử tất cả, rồi dồn thời gian cho kế hoạch tốt nhất dựa trên chiều dài đo thật.
>
> Trên 11 đơn hàng mẫu, hiệu suất sử dụng vải chung đạt **89,34%**, mọi sơ đồ đều được một chương trình độc lập kiểm tra lại.

## 2. Hai vòng thi là hai bài toán khác nhau

| | Vòng loại | Chung kết |
|---|---|---|
| Mục tiêu | Xếp nhiều bộ nhất lên một tấm vải | Dùng ít vải nhất cho cả đơn hàng |
| Tấm vải | Cố định 6000 × 1500 mm | Khổ cố định, chiều dài tự chọn |
| Cỡ | Một cỡ | Nhiều cỡ, trộn chung trên sơ đồ |
| Góc xoay | Tự do 0–360° | Chỉ 0° hoặc 180°, ba chế độ |
| Khe giữa chi tiết | Tối thiểu 1 mm | Được chạm nhau, sai số 0,01 mm |
| Số lớp, bàn trải | Không có | Phải lập kế hoạch và đề xuất |

Vì vậy **không được so thẳng** 81,52% của vòng loại với 89,34% của chung kết. Phép so công bằng ở mục 6.

## 3. Quy trình tổng thể

1. **Đọc và kiểm tra đơn hàng:** báo thiếu chi tiết, cỡ không có mẫu rập, chi tiết rộng hơn khổ vải.
2. **Dựng sẵn bảng va chạm** cho mọi cặp chi tiết ở hai góc 0° và 180°.
3. **Đo mã hàng:** giác nhanh vài sơ đồ nhỏ để biết hao hụt thật của mã hàng đó.
4. **Lập tối đa 6 kế hoạch cắt** khác nhau, tất cả đúng tuyệt đối số lượng.
5. **Cho các kế hoạch đua nhau:** giác thử, loại dần, dồn thời gian cho kế hoạch dẫn đầu.
6. **Nén lần cuối** và kiểm tra chính xác trong lõi.
7. **Kiểm định độc lập** từ file kết quả, tính 8 chỉ tiêu, trả về ít nhất 3 phương án.

## 4. Từng thuật toán

### 4.1. Bảng va chạm chính xác (No-Fit Polygon)
- **Làm gì:** với hai chi tiết A và B, tính trước vùng mà B không được đặt vào vì sẽ chồng lên A.
- **Cách làm:** chia hình lõm thành các mảnh lồi, cộng Minkowski từng cặp mảnh, lấy đường bao chung. Kết quả lưu vào lưới 8 mm.
- **Lợi ích:** khi xếp, câu hỏi "có chồng không, chồng sâu bao nhiêu, đẩy hướng nào thì thoát" chỉ cần tra bảng. Gần đường biên thì tính lại chính xác, nên không bị sai số của lưới.
- **Vì sao hợp chung kết:** chỉ có hai góc xoay nên bảng dựng một lần, thường mất 1–6 giây.

### 4.2. Tìm kiếm kiểu Sparrow: cho phép chồng, rồi gỡ
- **Ý tưởng:** xếp dần từng chi tiết dễ bị kẹt, vì chi tiết đặt trước chặn chi tiết sau. Cách này làm ngược lại: rút ngắn sơ đồ một chút, chấp nhận các chi tiết chồng nhau, rồi dịch chúng đến khi hết chồng. Gỡ được thì rút tiếp.
- **Mỗi bước dịch:** thử 60 vị trí ngẫu nhiên và 30 vị trí gần chỗ cũ, tinh chỉnh 4 vị trí tốt nhất rồi chọn.
- **Nguồn:** dựa trên ý tưởng công bố của Sparrow (Gardeyn và cộng sự, 2025). Chúng tôi tự viết lại toàn bộ bằng C++20.

### 4.3. Tìm kiếm cục bộ có dẫn hướng (Guided Local Search)
- **Vấn đề:** hai chi tiết có thể đẩy qua đẩy lại mãi mà không thoát.
- **Cách làm:** cặp nào còn chồng thì "tiền phạt" của cặp đó tăng 1,2–2 lần sau mỗi vòng, đến khi chúng buộc phải tìm chỗ khác. Hết chồng thì tiền phạt giảm dần.
- **Khi vẫn kẹt:** đổi chỗ hai chi tiết lớn, kéo theo các chi tiết nhỏ quanh đó, rồi làm lại.

### 4.4. Tách đồng thời và nén cuối
- **Tách đồng thời:** khi chỉ còn chồng dưới 4 mm, đẩy tất cả các cặp ra cùng lúc theo đúng hướng vuông góc.
- **Nén cuối:** 15% thời gian cuối rút sơ đồ bằng bước rất nhỏ, từ 0,08% xuống 0,0016% chiều dài.

### 4.5. Lập kế hoạch cắt bằng quy hoạch ràng buộc (OR-Tools CP-SAT)
- **Biến số:** số bộ từng cỡ trên mỗi sơ đồ và số lớp trải, đều là số nguyên.
- **Ràng buộc cứng:** tổng cắt ra đúng bằng đơn hàng; tuân theo số lớp, số bộ và chiều dài bàn nếu người dùng nhập.
- **Tự đo, không đoán:** hao hụt hai đầu sơ đồ và độ khít được đo trên chính mã hàng, không dùng hằng số có sẵn. Nhờ vậy xử lý được mã hàng lạ, khổ vải lạ, cỡ lạ.

### 4.6. Cuộc đua giữa các kế hoạch (Successive Halving)
- **Vấn đề:** kế hoạch tốt trên giấy chưa chắc giác khít.
- **Cách làm:** 24% thời gian giác thử tất cả, giữ 3 kế hoạch; 20% giác tiếp, giữ 1; 56% còn lại dồn cho kế hoạch thắng. Sơ đồ đã giác được dùng lại, không bỏ phí.

### 4.7. Phản hồi khi bàn cắt ngắn
- Tỷ lệ cỡ nào không xếp vừa bàn thì bị cấm, kéo theo mọi tỷ lệ chứa nó, rồi lập kế hoạch lại.
- Nếu chứng minh được là không thể, phần mềm trả lời "không khả thi" kèm lý do.

### 4.8. Khóa chi tiết rồi giác lại
- Chi tiết người dùng khóa trở thành vật cản đứng yên; các chi tiết khác được xếp lại quanh nó.
- Nếu sơ đồ đưa vào đang hợp lệ, kết quả không bao giờ dài hơn sơ đồ đó.

### 4.9. Hai lớp kiểm tra độc lập
- **Trong lõi C++:** kiểm tra lại bằng số thực độ chính xác kép và một phương pháp khác hẳn (trục phân tách), không dùng bảng va chạm.
- **Bên ngoài:** chương trình Python dùng thư viện Shapely đọc lại đúng file kết quả, kiểm tra góc xoay, biên vải, chồng lấn, đủ bộ, đúng số lượng.
- **Đã thử phá:** cố ý làm hỏng file theo 10 kiểu, chương trình bắt đủ 10.

### 4.10. Khai thác phần cứng
- Chạy song song trên toàn bộ luồng CPU; mỗi lệnh AVX2 lọc va chạm với 8 chi tiết cùng lúc.

## 5. Sparrow-NFP v1 và v2 khác gì nhau

Cách giác cốt lõi giống nhau. **v2 không giác khít hơn v1 một cách rõ ràng** (87,35% so với 87,23% ở cùng điều kiện, chênh lệch nhỏ hơn dao động giữa các lần chạy). Giá trị của v2 là đúng, bền và đủ chức năng.

| | v1 | v2 |
|---|---|---|
| Trộn nhiều cỡ S/M/L/XL, cắt đúng 100% từng cỡ | Có | Có |
| Tên cỡ lạ, số cỡ bất kỳ | Có | Có, có test riêng |
| Ba chế độ chiều hướng | Có | Có |
| Giới hạn số lớp, số bộ | Có | Có |
| Giới hạn chiều dài bàn | Có, nhưng bàn quá ngắn thì văng lỗi | Báo "không khả thi" kèm lý do |
| Luôn đủ 3 phương án | Không, khi giới hạn quá chặt | Có |
| Khóa chi tiết rồi giác lại | Không | Có |
| Giác theo tỷ lệ cỡ nhập sẵn hoặc gợi ý | Không | Có |
| Khóa góc 0°/180° từng chi tiết | Không | Có |
| Khe an toàn đo được | 0–0,0002 mm | Từ 0,0025 mm |
| Tham số lập kế hoạch | Hằng số viết sẵn | Đo trên từng mã hàng |
| Kiểm thử | 11 bộ mẫu | 42 ca khó, 15 test API, 99 lần benchmark |

**v1 đã đáp ứng yêu cầu khác cỡ của ban tổ chức.** Phần v1 thiếu là các chức năng chỉnh tay và tình huống giới hạn chặt. Web app dùng v2. Trên sheet, 8 bộ vẫn ghi v1 vì lần chạy đó cho kết quả tốt nhất; các kết quả này vẫn hợp lệ theo dung sai 0,01 mm.

## 6. So với solver vòng loại

### Trên bài toán chung kết: solver mới hơn 3,66 điểm

Chúng tôi chạy solver vòng loại (`solver.cpp`) trên đúng 11 đơn hàng chung kết, mỗi cỡ một tấm dài 6 m, đã bỏ khe 1 mm của vòng loại.

| Bộ | Solver vòng loại (%) | Sparrow-NFP v2 (%) | Chênh (điểm) |
|---|---|---|---|
| IN51 | 80,18 | 89,07 | +8,89 |
| 44720 | 83,24 | 88,94 | +5,71 |
| V3207-BLUE | 81,34 | 86,05 | +4,72 |
| 228 | 81,98 | 86,16 | +4,18 |
| 282626 | 86,05 | 90,01 | +3,96 |
| 9968 | 80,12 | 83,25 | +3,13 |
| PPJ-QJM-002-100CT | 83,90 | 86,49 | +2,59 |
| Z80252 | 89,14 | 90,54 | +1,41 |
| 232161 | 84,84 | 86,16 | +1,32 |
| 54304 | 86,79 | 87,25 | +0,46 |
| dev3-105-pcs | 95,31 | 94,98 | −0,34 |
| **Chung** | **83,69** | **87,35** | **+3,66** |

Quy ra vải: 7284 m xuống 6979 m, giảm **305 m (4,19%)** cho 11 đơn hàng.

Phép so này **nghiêng về phía solver vòng loại**, nên mức chênh là con số thận trọng:
- Nó được dùng thời gian tính gấp khoảng 2,7 lần (riêng dev3 chỉ có một cỡ nên bằng khoảng 0,7 lần).
- Nó vẫn xoay chi tiết tự do, kể cả khi đặt giới hạn 2 góc: **0/41 sơ đồ hợp lệ** theo luật 0°/180° của chung kết.
- Phần đơn hàng lẻ không đủ một tấm được tính theo tỷ lệ, như thể không lãng phí gì.

Điều kiện đo: solver vòng loại 30 giây × 4 luồng cho mỗi cỡ, chạy một lần. Solver mới 45 giây × 4 luồng cho cả đơn hàng, trung bình 3 hạt giống. Bản dùng để so là `solver.cpp` trên nhánh `main`, biên dịch bằng Visual Studio.

Solver vòng loại cũng **không làm được**: trộn cỡ trên một sơ đồ, lập số lớp và bàn trải, ba chế độ chiều hướng, khóa chi tiết.

### Trên bài toán vòng loại: solver cũ vẫn tốt hơn

Chúng tôi thử ngược lại trên 8 bộ vòng loại chọn ngẫu nhiên, cùng số bộ, cùng khe 1 mm. Mật độ trên phần vải đã dùng: solver vòng loại **83,60%**, solver mới **80,38%**; solver mới chỉ xếp vừa tấm 6 m ở 2/8 bộ.

Lý do: solver mới chỉ được xoay 0°/180° và chỉ có 60 giây với 4 luồng, trong khi mỗi tấm có 230–830 chi tiết. Nó được thiết kế cho sơ đồ khoảng 40–140 chi tiết của chung kết.

**Câu nên nói:** "Mỗi solver mạnh ở đúng bài toán của nó. Với luật chung kết, solver mới tiết kiệm hơn khoảng 4,19% vải, và là solver duy nhất trong hai cái cho ra sơ đồ hợp lệ."

## 7. Kết quả trên 11 đơn hàng mẫu

| Bộ | Bản đầu chung kết (%) | Sparrow-NFP tốt nhất (%) | Tăng (điểm) |
|---|---|---|---|
| dev3-105-pcs | 95,48 | 95,15 | −0,33 |
| Z80252 | 88,64 | 91,69 | +3,05 |
| IN51 | 86,27 | 91,18 | +4,91 |
| 282626 | 89,11 | 91,11 | +2,00 |
| 44720 | 87,48 | 90,81 | +3,33 |
| 54304 | 87,17 | 89,89 | +2,72 |
| 232161 | 85,92 | 88,74 | +2,82 |
| PPJ-QJM-002 | 85,40 | 88,74 | +3,34 |
| V3207-BLUE | 84,10 | 87,98 | +3,88 |
| 228 | 81,68 | 87,62 | +5,94 |
| 9968 | 82,01 | 85,91 | +3,90 |
| **Chung** | **85,73** | **89,34** | **+3,61** |

- "Bản đầu chung kết" là solver khác của nhóm, chạy khoảng 7 giây mỗi bộ; cột bên phải là kết quả tốt nhất ở 300 giây, chọn từ 1–4 lần chạy. **Khi nêu mức tăng 3,61 điểm, phải nói rõ điều này.**
- Quy ra vải: cả 11 đơn hàng giảm từ khoảng 7111 m xuống 6824 m, tức **287 m vải**.
- Một lần chạy 300 giây trung bình đạt khoảng 89,2%; 45 giây với 4 luồng đạt 87,35%.
- Chế độ mỗi bộ 1 chiều: 86,24%; tất cả 1 chiều: 84,03% (45 giây, 4 luồng).

## 8. Điểm nổi bật nên nhấn mạnh

1. **Kế hoạch được chọn bằng số đo thật,** không bằng công thức ước lượng.
2. **Va chạm chính xác tuyệt đối,** không xếp trên ảnh điểm rồi làm tròn.
3. **Không có tham số riêng cho dữ liệu mẫu.** Lõi giải mọi đơn hàng từ đầu, không tra kết quả lưu sẵn.
4. **Biết nói "không".** Yêu cầu bất khả thi được từ chối kèm lý do.
5. **Kiểm chứng độc lập hai lớp,** đọc lại đúng file nộp.
6. **Kỷ luật thực nghiệm.** Nhóm thử 10 cải tiến, đo nhiều hạt giống, và loại cả 10 vì mức tăng không vượt sai số. Đây là điểm cộng khi phản biện: nhóm biết cái gì không hiệu quả và có số để chứng minh.

## 9. Câu hỏi có thể gặp

**Phần này có phải AI không?**
Đây là tối ưu hóa: tìm kiếm heuristic và quy hoạch ràng buộc. Lõi giác **không dùng mô hình học máy**, vì nghiệm phải đúng tuyệt đối và giải thích được. AI sinh nội dung chỉ dùng ở trợ lý hỏi đáp, tách biệt với bộ giải.

**Có chắc là tối ưu nhất chưa?**
Chưa. Bài toán này thuộc loại NP-khó, không ai chứng minh được tối ưu ở quy mô này. Chúng tôi cam kết nghiệm hợp lệ và tốt trong thời gian cho phép.

**Vì sao chưa đạt 90% ở mọi bộ?**
Phần lớn vải mất ở khe 30–60 mm giữa các tấm lớn, do hình dáng rập. Bộ 9968 khó nhất: 33 lần giác riêng sơ đồ chính, cao nhất 86,03%.

**Chạy càng lâu càng tốt?**
Tăng rõ đến khoảng 180 giây, sau đó gần như không tăng: từ 45 lên 180 giây được khoảng 1 điểm, từ 180 lên 300 giây chỉ thêm khoảng 0,1.

**Dữ liệu lạ thì sao?**
Đã thử khổ vải hẹp và rộng, 1 đến 7 cỡ tên lạ, đơn hàng số nguyên tố, đơn chỉ vài sản phẩm, bàn rất ngắn, rập đảo chiều đỉnh: 42/42 ca đạt.

**Hai lần chạy có ra cùng kết quả không?**
Không hoàn toàn, vì tìm kiếm ngẫu nhiên chạy song song theo thời gian. Lần nào cũng hợp lệ; hiệu suất thường lệch nhau dưới 1 điểm.

## 10. Những điều không nên nói

- "Tăng từ 81,52% lên 89,34%": hai con số thuộc hai bài toán khác nhau. Con số được phép nói là **+3,66 điểm trên cùng 11 đơn hàng**.
- "Solver mới hơn solver cũ ở mọi mặt": trên bài toán vòng loại, solver cũ vẫn tốt hơn.
- "Tối ưu tuyệt đối" hoặc "trên 90% mọi bộ": 5/11 bộ đạt từ 90%.
- "AI giác sơ đồ": lõi giác không phải học máy.
- "v2 khít hơn v1": v2 hơn ở độ tin cậy và chức năng.

## 11. Công cụ sử dụng

| Thành phần | Vai trò |
|---|---|
| C++20, AVX2 | Lõi giác, tự viết |
| Google OR-Tools | Lập kế hoạch cắt (CP-SAT) |
| Shapely | Kiểm định độc lập |
| FastAPI | Cổng kết nối web app |

Giấy phép: OR-Tools dùng Apache-2.0, Shapely dùng BSD-3-Clause (kèm GEOS, LGPL-2.1). Cả hai đã được thêm vào `THIRD_PARTY_NOTICES.md` ở nhánh bàn giao.

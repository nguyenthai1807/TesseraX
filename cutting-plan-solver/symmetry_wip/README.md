# Đối xứng tâm 180° (thử nghiệm)

Pha cải tiến chạy sau solver bản chốt. **Chưa nối vào `solver/api.py` hay web.**

1. Bản chốt (`../solver`) giải đơn hàng đủ thời gian TA.
2. Trong TB giây tiếp theo: tìm sơ đồ đối xứng tâm (xếp một nửa số bộ, nửa kia là bản xoay 180°), nén tiếp các sơ đồ đang có, rồi chọn lại kế hoạch bằng CP-SAT.
3. Chỉ nhận kết quả khi tổng vải giảm và validator báo 0 lỗi; nếu không, trả nguyên kết quả bản chốt.

## Chạy

Build cả `solver/` (dùng `../build.bat`) và thư mục này (`build.bat`), rồi:

    set DATA_DIR=<thư mục chứa 54304.json, 228.json, ...>
    python symmetry_wip/plus.py 54304 21 190 90 4 chain

Tham số: bộ dữ liệu, hạt giống, TA, TB, số luồng, `chain` hoặc `control`. `score.py <hạt giống> <số luồng>` chấm lại các file kết quả.

## Kết quả (1 hạt giống, 4 luồng, 190 + 90 giây)

| Bộ | Bản chốt 190 giây | Thêm 90 giây |
|---|---|---|
| 54304 | 89,00 | 89,50 |
| PPJ-QJM-002-100CT | 87,86 | 88,80 |
| 9968 | 85,22 | 85,43 |
| 228 | 86,95 | 87,03 |
| V3207-BLUE | 87,38 | 87,45 |
| 232161 | 88,14 | 88,16 |
| Chung 6 bộ | 87,37 | 87,67 |

Bản mới được thêm 90 giây, nên bảng này chưa chứng minh thuật toán tốt hơn bản chốt ở cùng tổng thời gian.

## Giới hạn

- Chỉ hỗ trợ chế độ tự do 180°, không nhận giới hạn số lớp, số bộ, chiều dài bàn, khóa chi tiết hay khóa góc.
- Chưa chạy bộ stress và test API. Mới build trên Windows.

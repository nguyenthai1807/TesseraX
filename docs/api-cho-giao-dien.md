# API mà giao diện cần cho bài chạy khoảng 5 phút

Giao diện hiện chạy được với API cũ. Các thay đổi dưới đây dành cho người phụ trách backend, xếp theo mức độ cần thiết.

## 1. Bộ giác chính trên máy trình diễn

Khi không tìm thấy bộ giác C++, `/api/solve` dùng `python_shelf`. Với rập của đề 000610, bản dự phòng cho 11 bộ (37,62%), còn sơ đồ đã lưu có 26 bộ (88,93%). Máy dùng để trình diễn cần có một trong các file mà `web/server.py` đang tìm, ví dụ `solver_v35.exe` ở thư mục gốc.

## 2. Thời gian giác tối đa 300 giây

`/api/solve` đang ép `time_limit` về khoảng 3 đến 60 giây mà không báo lại. Cần:

- nâng mức tối đa lên 300;
- trả `max_time_limit` trong `/api/summary`. Giao diện đã đọc sẵn trường này, nếu không có thì dùng 60.

## 3. Chạy nền và hỏi trạng thái

Hiện một yêu cầu giữ kết nối đến khi giác xong. Kết nối mở vài phút dễ bị trình duyệt, proxy hoặc mạng ngắt, và khi đó kết quả bị mất. Đề xuất:

`POST /api/jobs` nhận cùng nội dung với `/api/solve`, trả ngay:

```json
{ "job_id": "abc123", "time_limit": 300 }
```

`GET /api/jobs/{job_id}`, giao diện hỏi mỗi giây:

```json
{
  "state": "running",
  "elapsed_s": 84.2,
  "best_n": 24,
  "best_util": 82.1,
  "result": null
}
```

- `state`: `queued`, `running`, `done`, `failed` hoặc `cancelled`.
- `best_n`, `best_util`: kết quả tốt nhất đến lúc đó, để `null` nếu bộ giác chưa báo được.
- `result`: khi xong, có cùng cấu trúc với phản hồi của `/api/solve`.
- `error`: lý do, khi `state` là `failed`.

Có `best_n` thì màn hình chờ mới hiện được tiến triển thật. Hiện giao diện chỉ hiện thời gian đã chạy và ghi rõ hình động là minh họa.

`DELETE /api/jobs/{job_id}` dừng tiến trình giác. Nút "Dừng chờ" hiện chỉ ngắt phía trình duyệt, máy chủ có thể vẫn chạy tiếp.

## 4. File rập theo mã đề

Giác theo mã đề trả 404 khi máy không có file rập. Cần đặt bộ đề vào nơi `find_input_path` tìm, hoặc trả danh sách mã đề có sẵn để giao diện chỉ hiện các đề đó.

Phần 3 cần sửa cả giao diện. Khi API có sẵn, đổi chỗ gọi `/api/solve` trong `web/static/index.html` sang hỏi trạng thái.

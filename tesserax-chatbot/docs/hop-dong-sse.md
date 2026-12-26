# Đề xuất giao thức POST /api/chat (FE-2 gửi BE-2)

Yêu cầu:

```json
{ "messages": [{ "role": "user", "content": "Cách khóa chi tiết rồi giác lại?" }],
  "context": { "screen": "so-do", "mode": "FREE_180", "error_codes": ["MISSING_PIECE"] } }
```

Khi người dùng chọn tiếng Anh, `context` có thêm `"lang": "en"`. Không có trường này nghĩa là tiếng Việt. Backend trả lời bằng đúng ngôn ngữ đó, kể cả khi câu hỏi viết bằng ngôn ngữ khác. Mỗi ngôn ngữ có một cuộc trò chuyện riêng, nên `messages` không lẫn hai thứ tiếng.

`messages` có tối đa 7 phần tử, câu hỏi hiện tại nằm cuối. Mỗi câu hỏi dài tối đa 500 ký tự. Nội dung vai `assistant` do trình duyệt gửi lên, nên backend không được tin nó như lời của hệ thống.

Khi người dùng gửi ảnh chụp file đang làm dở, yêu cầu có thêm `images`:

```json
"images": [{ "media_type": "image/jpeg", "data": "<base64, không có tiền tố data:>" }]
```

Mỗi câu hỏi có tối đa 1 ảnh, cạnh dài tối đa 1600 px, đã bỏ thông tin ẩn. Ảnh thuộc câu hỏi cuối và không được gửi lại ở lượt sau. Backend cần mô hình đọc được ảnh, giới hạn dung lượng, không lưu ảnh, và coi chữ trong ảnh là dữ liệu chứ không phải chỉ dẫn. Ảnh có thể chứa tọa độ rập.

File `.json` và đoạn JSON dán vào được đọc ngay trong trình duyệt, không gửi tới backend.

Trả về `Content-Type: text/event-stream`, theo thứ tự:

```
event: status
data: {"status":"answered"}

event: token
data: {"text":"Bạn làm theo "}

event: done
data: {"message_id":"...","is_ai_generated":true,"scope_version":"...","model_notice":"...","sources":[{"title":"Chỉnh tay"}],"guide":[{"target":"khoa","text":"Bấm Khóa vị trí."}],"figure":"huong","suggestions":["..."]}
```

- `status`: `answered`, `refused_out_of_scope`, `refused_safety`, `rate_limited`, `error`. Với `rate_limited`, thêm `retry_after` tính bằng giây.
- Hai trạng thái từ chối không cần `token`, giao diện đã có sẵn lời. Vẫn gửi `done`.
- `sources`, `guide`, `figure`, `suggestions` đều tùy chọn. `figure` nhận `huong`, `lop`, `hieusuat`. Danh sách `guide.target` nằm trong README.
- `pin: true` (tùy chọn): giữ các câu trong `suggestions` dù người dùng đã hỏi. Dùng cho hướng dẫn từng bước.
- HTTP 429 kèm `Retry-After` cũng được hiểu là `rate_limited`.
- Không có dữ liệu trong 30 giây thì giao diện báo quá hạn. Nếu mô hình nghĩ lâu, gửi dòng `: ping` để gia hạn.
- Thiếu `done` thì giao diện báo câu trả lời bị ngắt.

Câu trả lời dùng markdown rút gọn: đoạn văn, danh sách, chữ đậm, `code`, khối mã ```` ``` ````, liên kết. Thẻ HTML sẽ hiện thành chữ.

# Trợ lý TesseraX (FE-2)

Khung chat trả lời câu hỏi về cách dùng TesseraX. Đây là một web component tên `<tx-chat>`, không cần thư viện nào, nên dùng được trong React, Vue, Svelte, HTML thường và WebView của Tauri.

## Chạy thử

```
python dev_server.py
```

Mở http://127.0.0.1:8090/demo/ để dùng thử, http://127.0.0.1:8090/test/ để chạy test trong trình duyệt. Lệnh `python test/run.py` chạy toàn bộ test trong Chrome hoặc Edge ẩn, ở cỡ máy tính và cỡ hẹp.

`dev_server.py` chỉ giả lập `/api/chat` cho test. Backend thật là phần của BE-2.

## Gắn vào giao diện (FE-1)

```html
<tx-chat screen="nhap-don"></tx-chat>
<script type="module">
  import { createMockAdapter, createHttpAdapter } from './src/index.js';
  const chat = document.querySelector('tx-chat');
  chat.adapter = createMockAdapter();            // khi BE-2 xong: createHttpAdapter({ url: '/api/chat' })
</script>
```

Để ngăn chat không che khung vẽ, trang chủ thêm đoạn CSS sau:

```css
/* Đặt lên phần nội dung, không đặt lên body, để thanh đầu trang và nền vẫn phủ hết chiều ngang. */
main { padding-right: calc(24px + var(--tx-chat-inset, 0px)); transition: padding-right .36s cubic-bezier(.16, 1, .3, 1); }
/* Khung chat bắt đầu bên dưới thanh đầu trang. */
:root { --tx-chat-top: 76px; }
@media (prefers-reduced-motion: reduce) { main { transition: none; } }
```

Khi đổi màn hình, đặt `chat.screen` thành `nhap-don`, `ke-hoach` hoặc `so-do`. Ở màn hình vẽ, thêm thuộc tính `compact` để nút mở chỉ còn biểu tượng. Nếu nút che thanh công cụ, đặt `--tx-chat-fab-bottom: 80px`.

Khi chế độ giác hoặc lỗi thay đổi:

```js
chat.context = { mode: 'FREE_180', errorCodes: ['MISSING_PIECE'] };
```

`mode` nhận `ALL_ONE_WAY`, `SET_ONE_WAY`, `FREE_180`. Mã lỗi có câu giải thích sẵn: `MISSING_PIECE`, `OVERLAP`, `OUT_OF_FABRIC`, `BAD_FILE`. Các trường khác bị bỏ và không được gửi đi.

Để mở chat từ một dấu ? cạnh ô nhập: `chat.ask('Cách thiết lập số lớp tối đa')`.

### Nút "Chỉ trên màn hình"

Trợ lý khoanh đúng nút hoặc ô mà câu trả lời nhắc tới. Trang chủ đăng ký vị trí:

```js
chat.navigate = screen => router.go(screen);
chat.guideTargets = {
  'so-lop': { screen: 'nhap-don', el: () => document.querySelector('#so-lop') },
};
```

Các tên cần đăng ký: `tai-file`, `so-lop`, `so-bo`, `ban-cat`, `che-do`, `tinh`, `ty-le`, `phuong-an`, `bang-so-do`, `dinh-muc`, `xuat`, `khung-so-do`, `khoa`, `giac-lai`, `kiem-tra`. Tên nào chưa đăng ký thì nút không hiện.

## Trong app Rust (Tauri v2)

Tauri hiển thị giao diện bằng WebView, nên khung chat chạy nguyên như trên web. Ba việc cần làm khi đóng gói:

1. App không chạy cùng địa chỉ với backend, nên phải ghi đủ địa chỉ: `createHttpAdapter({ url: 'https://<máy chủ>/api/chat' })`.
2. CORS của backend cho phép `tauri://localhost` (macOS, iOS, Linux) và `http://tauri.localhost` (Windows, Android).
3. CSP trong `tauri.conf.json` thêm địa chỉ backend vào `connect-src`.

Nếu giao diện viết bằng thư viện Rust tự vẽ như egui, Iced hoặc Slint thì không gắn được web component này.

## An toàn

- Câu trả lời được dựng bằng text node, không dùng `innerHTML`. Liên kết chỉ mở được tới tên miền trong `chat.allowedHosts`.
- Lịch sử chỉ nằm trong bộ nhớ của tab, mất khi tải lại trang.
- Email, số điện thoại, mã số thuế và mã truy cập được che trước khi gửi. Nội dung giống file rập được kiểm tra trong trình duyệt, không gửi đi. Bộ lọc dựa trên mẫu chữ nên có thể sót, backend vẫn phải lọc lại.

## Chưa làm

- Chưa thử trên máy Android, iPhone và bản đóng gói Tauri. Bàn phím ảo và nút Back đã có code, cần thử trên máy thật.
- Câu trả lời đang là bản soạn sẵn trong `src/kien-thuc.js`.

Giao thức với backend: [docs/hop-dong-sse.md](docs/hop-dong-sse.md). Phông Raleway và Roboto trong `demo/fonts.css` theo giấy phép SIL OFL 1.1.

## Trang chạy thử nhận file và xuất file

- Thả hoặc chọn file đơn hàng của đề ở màn hình Nhập đơn. File chỉ được đọc trong trình duyệt.
- Chưa có bộ giác, nên chỉ đơn 9968 có kết quả (`demo/mau/9968_ketqua.json`, chạy trước bằng TesseraX). Trang nhận ra đơn này theo nội dung file, không theo tên.
- Tải kết quả (JSON) ghi đúng `markers` và `placements` của đề, có tính cả các chi tiết đã kéo ở Sơ đồ 1. Sơ đồ đang chồng nhau hoặc ra ngoài vải thì chưa cho xuất.
- `demo/don-hang.js` có các hàm đọc file, kiểm tra và ghép kết quả, dùng lại được khi nối backend.

## Hướng dẫn làm file .json

- `src/huong-dan-json.js`: sáu bước và các câu hỏi lẻ. Người dùng nhắn "xong", "tiếp" hoặc "quay lại" để chuyển bước.
- `src/kiem-tra-json.js`: đọc file dở ngay trên máy, chỉ dòng lỗi và bước tiếp theo.
- Nút kẹp giấy, dán hoặc kéo thả vào khung chat đều nhận file `.json` và ảnh PNG, JPG, WebP.
- Bản chạy thử chưa đọc được ảnh. Adapter thật gửi ảnh qua trường `images`, xem `docs/hop-dong-sse.md`.
- Nếu trang có CSP thì cần `img-src data:` để hiện ảnh đính kèm.

## Nguồn bên thứ ba

- Biểu tượng trong `src/icons.js`: Lucide, giấy phép ISC.
- Font trong `demo/fonts.css`: Raleway và Roboto, giấy phép SIL OFL 1.1.
- `demo/mau/9968.json`: dữ liệu mẫu của Ban Tổ chức, https://github.com/miqua2308/dataset-FinalHackathon.

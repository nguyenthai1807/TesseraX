# TesseraX Web & Cross-Platform App (FE-1 + FE-2)

Ứng dụng web & đa nền tảng (React 19 + TypeScript + Vite + Tauri v2) cho bài toán **Lập kế hoạch cắt (Cutting Plan) & Giác sơ đồ đa cỡ S · M · L · XL**, đã tích hợp trực tiếp Web Component `<tx-chat>` của **FE-2**.

## Chạy nhanh trên máy local

```bash
cd frontend
npm install
npm run dev
```

Mở `http://localhost:5173`.

## Cấu trúc tích hợp FE-1 ↔ FE-2

- `src/chatbot/`: bản đồng bộ từ `../tesserax-chatbot/src/` (`<tx-chat>`).
- `src/components/ChatSlot.tsx`: gắn `<tx-chat>`, đồng bộ `screen` (`nhap-don` / `ke-hoach` / `so-do`), `context` (`mode`, `errorCodes`), `navigate`, đồng thời điều khiển mascot **Tessy** (đi dạo 60fps → chào → chạy lại khung chat → suy nghĩ khi streaming → bóng đèn sáng khi trả lời xong) và nút cầu denim kiểu Grok.
- Khi **BE-2** hoàn tất `/api/chat`, chỉ cần đổi `createMockAdapter()` sang `createHttpAdapter({ url: '/api/chat' })` trong `src/components/ChatSlot.tsx`.
- Khi **BE-1** hoàn tất Rust API (`/api/plan/jobs`), đặt `VITE_API_BASE` hoặc chạy server tại `http://127.0.0.1:8080` (đã cấu hình proxy trong `vite.config.ts`).

## Build sản phẩm

```bash
npm run build
```

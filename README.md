<div align="center">

# Thống Kê Sộp Pe

**Bộ công cụ phân tích chi tiêu Shopee, kiểm tra giảm giá ảo, chấm điểm uy tín shop và theo dõi giá — xử lý 100% cục bộ trên trình duyệt**

[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-2563eb?style=flat-square&logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/mv3/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-0ea5e9?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6-7c3aed?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)

**Tiếng Việt** · [English](./README.en.md)

</div>

> [!IMPORTANT]
> **Cài đặt bản mới nhất tại Chrome Extension Store** — Tìm kiếm **Thống Kê Sộp Pe** trên Chrome Web Store để cài đặt và nhận cập nhật tự động chính thức.

---

## Tổng quan

**Thống Kê Sộp Pe** là tiện ích mở rộng Chrome (Manifest V3) dành cho người mua hàng trên `shopee.vn`. Tiện ích giúp tổng hợp chi tiêu cá nhân, đánh giá mức độ ưu đãi thực sự của sản phẩm, chấm điểm uy tín gian hàng, phân tích nhận xét theo từng phân loại và theo dõi biến động giá theo thời gian.

Toàn bộ dữ liệu đơn hàng, lịch sử giá và chỉ số thống kê được lưu trữ và tính toán **cục bộ ngay trên trình duyệt** (`IndexedDB` & `chrome.storage.local`), không gửi cookie hay lịch sử mua hàng cá nhân lên máy chủ bên thứ ba.

---

## Tính năng chính

### 1. Hồ sơ tài chính mua sắm & hiệu suất voucher
- Thống kê tổng chi thực tế, tổng tiền tiết kiệm từ voucher/mã giảm giá, tỷ lệ tối ưu (%) và trung bình mỗi đơn hàng/sản phẩm.
- Biểu đồ chi tiêu trực quan theo tháng, theo gian hàng và bộ lọc theo khoảng thời gian.
- Thiết lập ngân sách tháng kèm cảnh báo tự động khi chạm ngưỡng `80%` và `100%`.

### 2. Radar giảm giá ảo & độ uy tín shop (0–100)
- Ghi nhận lịch sử giá cục bộ qua từng lần xem sản phẩm hoặc kiểm tra định kỳ.
- Phát hiện dấu hiệu nâng giá gốc rồi giảm sâu (khuyến mại ảo) dựa trên dữ liệu giá thực tế đã lưu.
- Chấm điểm độ uy tín gian hàng (`0–100`) ngay trên trang sản phẩm dựa trên tỷ lệ phản hồi, đánh giá shop, tuổi đời shop và huy hiệu Mall/Yêu thích.

### 3. So sánh giá & đề xuất sản phẩm tương tự (Opt-in)
- Hỗ trợ 3 chế độ ngay trên trang sản phẩm và trong Popup/Side Panel: **So sánh giá**, **Sản phẩm liên quan** và **Giá tăng dần**.
- Phân nhóm **Cùng sản phẩm / cùng model** và **Sản phẩm thay thế tương đương**, tự động lọc bỏ phụ kiện không liên quan và tính mức chênh lệch giá tốt hơn.
- Tính năng gợi ý ưu đãi mở rộng chỉ kích hoạt khi người dùng bật và xác nhận đồng ý; chỉ gửi thông tin công khai của sản phẩm đang xem (tên, giá, mã sản phẩm/shop), tuyệt đối không gửi cookie hay lịch sử đơn hàng.

### 4. Thống kê đánh giá theo phân loại
- Quét nhận xét sản phẩm trực tiếp trên trang Shopee để thống kê số lượng, tỷ lệ `%` và điểm sao trung bình theo từng phân loại/màu sắc.
- Tự động gợi ý phân loại được đánh giá cao nhất và hỗ trợ xuất dữ liệu `CSV` / `JSON`.

### 5. Theo dõi biến động giá & nhãn lưới tìm kiếm
- Lưu sản phẩm cần theo dõi, đặt giá mục tiêu và nhận thông báo trình duyệt khi giá giảm đạt ngưỡng.
- Hiển thị nhãn trực tiếp trên trang tìm kiếm Shopee: *Đã mua*, *Đang theo dõi*, *Giá tốt nhất*, *Nghi giảm ảo*.

### 6. Trải nghiệm linh hoạt
- Hỗ trợ **Popup**, **Chrome Side Panel**, bảng phân tích nhúng trực tiếp dưới trang sản phẩm và widget nổi thu gọn.
- Giao diện **Light Mode / Dark Mode**, song ngữ **Tiếng Việt / English**, hỗ trợ xuất thẻ ảnh báo cáo `PNG`.

---

## Kiến trúc mã nguồn

```text
src/
├── background/         # Service worker: quét đơn hàng, đánh giá, theo dõi giá, phân tích sản phẩm
├── content/            # Content scripts nhúng trên shopee.vn (bảng PDP, nhãn lưới, widget, bridge)
├── offscreen/          # Offscreen document hỗ trợ quét dữ liệu dài ổn định khi đóng popup
├── entries/            # Điểm khởi chạy giao diện Popup & Side Panel
├── shared/             # Kiểu dữ liệu, bộ phân tích deal/review, bộ lọc so sánh, lưu trữ, i18n
└── ui/                 # Giao diện React (Dashboard, Đơn hàng, Theo dõi giá, Đánh giá, Cài đặt)
```

---

## Cài đặt & Phát triển

### Yêu cầu môi trường
- Node.js `>= 20`
- npm `>= 10`
- Google Chrome `>= 114`

### Các lệnh phát triển

```bash
# Cài đặt thư viện phụ thuộc
npm install

# Kiểm tra kiểu TypeScript
npm run typecheck

# Build bản chạy unpacked vào thư mục dist/
npm run build

# Build, kiểm tra hợp lệ MV3/locales/bảo mật và đóng gói file .zip trong release/
npm run package
```

### Cài đặt bản phát triển trên Chrome
1. Chạy `npm run build` để tạo thư mục `dist/`.
2. Mở `chrome://extensions/` trên Google Chrome.
3. Bật **Chế độ dành cho nhà phát triển (Developer mode)**.
4. Chọn **Tải tiện ích đã giải nén (Load unpacked)** và trỏ tới thư mục `dist/`.

---

## Quyền riêng tư & Bảo mật

- **Xử lý cục bộ:** Dữ liệu đơn hàng, lịch sử giá và danh sách theo dõi được lưu trong `IndexedDB` (`shopee_statics_db`) và `chrome.storage.local`.
- **Giám sát phiên an toàn:** Chỉ đọc thời hạn hết hạn (`expirationDate`) của cookie phiên `shopee.vn` để cảnh báo sắp hết hạn; không lưu, ghi log hay gửi giá trị cookie/token ra ngoài.
- **Quyền kiểm soát của người dùng:** Mọi tính năng đề xuất sản phẩm mở rộng đều có công tắc bật/tắt riêng trong **Cài đặt**, yêu cầu xác nhận đồng ý trước khi gửi metadata sản phẩm và chỉ mở liên kết ưu đãi khi người dùng chủ động nhấn nút.

---

## Tác giả & Liên hệ

- **Tác giả:** Nguyễn Thế Lợi — Software & AI Systems Engineer
- **Website:** https://theloi.io.vn/
- **Blog kỹ thuật:** https://blog.theloi.io.vn/
- **Chính sách quyền riêng tư:** https://theloi.io.vn/privacy-policy/

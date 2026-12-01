<p align="center">
  <img src="public/icon/128.png" width="112" alt="Logo Thống Kê Sộp Pe">
</p>

<h1 align="center">Thống Kê Sộp Pe — Shopee Statistics</h1>

<p align="center"><strong>Hiểu rõ lịch sử mua sắm. Kiểm tra ưu đãi thực chất. Mua hàng thông minh hơn trên Shopee.</strong></p>
<p align="center">Tiện ích mở rộng Chrome (Manifest V3) phân tích chi tiêu Shopee, phát hiện giảm giá ảo, chấm điểm uy tín shop, thống kê đánh giá phân loại và theo dõi biến động giá — xử lý <strong>100% cục bộ</strong> trên trình duyệt.</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo"><img alt="Cài đặt trên Chrome Web Store" src="https://img.shields.io/badge/Chrome_Web_Store-Cài_đặt_bản_mới_nhất-EE4D2D?style=for-the-badge&logo=googlechrome&logoColor=white"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-0F766E?style=for-the-badge"></a>
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-2563eb?style=flat-square&logo=googlechrome&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.x-3178c6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-0ea5e9?style=flat-square&logo=react&logoColor=white">
  <img alt="Vite 6" src="https://img.shields.io/badge/Vite-6-7c3aed?style=flat-square&logo=vite&logoColor=white">
  <img alt="Local Processing" src="https://img.shields.io/badge/Xử_lý-100%25_Cục_bộ-16A34A?style=flat-square">
</p>

<p align="center">
  <strong>Tiếng Việt</strong> · <a href="./README.en.md">English</a>
</p>

<p align="center">
  <a href="#ảnh-minh-họa">Ảnh minh họa</a> ·
  <a href="#tính-năng-chính">Tính năng</a> ·
  <a href="#cài-đặt">Cài đặt</a> ·
  <a href="#kiến-trúc-mã-nguồn">Kiến trúc</a> ·
  <a href="#quyền-truy-cập--bảo-mật">Quyền & Bảo mật</a> ·
  <a href="#phát-triển">Phát triển</a> ·
  <a href="https://github.com/lowji194/Shopee-statistics/issues">Hỗ trợ</a>
</p>

---

> [!IMPORTANT]
> **Cài đặt bản mới nhất tại Chrome Extension Store:** Tải và nhận cập nhật tự động chính thức tại [**Chrome Web Store — Thống Kê Sộp Pe**](https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo).
> Kho mã nguồn này cung cấp phiên bản cộng đồng mã nguồn mở (MIT) để tham khảo, kiểm tra tính minh bạch và tự build cục bộ; một số tính năng nâng cao trên bản phát hành chính thức có thể không nằm trong mã nguồn công khai này.

---

## Tổng quan

**Thống Kê Sộp Pe** giúp người mua sắm trên `shopee.vn` nắm bắt toàn bộ bức tranh tài chính cá nhân mà không cần tự thu thập hóa đơn hay lập bảng tính thủ công. Khởi đầu từ một script chạy trên Console trình duyệt, dự án đã được phát triển thành tiện ích Chrome Manifest V3 hoàn chỉnh với giao diện React hiện đại.

Toàn bộ dữ liệu đơn hàng, lịch sử giá và chỉ số thống kê được lưu trữ và tính toán **cục bộ ngay trên trình duyệt** (`IndexedDB` & `chrome.storage.local`), tuyệt đối không gửi cookie hay lịch sử mua hàng cá nhân lên máy chủ bên thứ ba.

---

## Ảnh minh họa

Các ảnh chụp màn hình chính thức từ trang niêm yết của dự án trên **Chrome Web Store**:

<p align="center">
  <a href="https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo">
    <img src="docs/screenshots/store/store-01.png" width="100%" alt="Thống Kê Sộp Pe — Giao diện tổng quan chính thức trên Chrome Web Store">
  </a>
</p>

| Phân tích & Theo dõi giá | Chi tiết sản phẩm & Đánh giá |
| :---: | :---: |
| ![Ảnh minh họa 2](docs/screenshots/store/store-02.png) | ![Ảnh minh họa 3](docs/screenshots/store/store-03.png) |
| **Thống kê phân loại & Bộ lọc** | **Side Panel & Tùy biến giao diện** |
| ![Ảnh minh họa 4](docs/screenshots/store/store-04.png) | ![Ảnh minh họa 5](docs/screenshots/store/store-05.png) |

<p align="center">
  <a href="https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo"><strong>Cài đặt Thống Kê Sộp Pe trên Chrome Web Store →</strong></a>
</p>

---

## Tính năng chính

### 1. Hồ sơ tài chính mua sắm & Hiệu suất voucher
- Thống kê **tổng chi thực tế**, **tổng tiền tiết kiệm** từ voucher/mã giảm giá, tỷ lệ tối ưu (`%`) và trung bình mỗi đơn hàng/sản phẩm.
- Biểu đồ chi tiêu trực quan theo **tháng**, theo **gian hàng** và bộ lọc linh hoạt theo khoảng thời gian.
- Thiết lập **ngân sách tháng** kèm thông báo trình duyệt tự động khi chạm ngưỡng `80%` và `100%`.

### 2. Radar phát hiện giảm giá ảo & Chấm điểm uy tín shop (`0–100`)
- Tự động ghi nhận lịch sử giá cục bộ qua từng lần xem sản phẩm hoặc kiểm tra định kỳ.
- Phân tích giá bán hiện tại so với giá niêm yết gốc và lịch sử giá đã lưu để cảnh báo dấu hiệu **nâng giá gốc rồi giảm sâu (khuyến mại ảo)**.
- Chấm điểm **độ uy tín gian hàng (`0–100`)** ngay trên trang sản phẩm dựa trên tỷ lệ phản hồi, điểm đánh giá shop, tuổi đời gian hàng và huy hiệu Mall/Yêu thích.

### 3. So sánh giá & Đề xuất sản phẩm tương tự (Opt-in)
- Hỗ trợ 3 chế độ xem ngay dưới trang sản phẩm và trong Popup/Side Panel: **So sánh giá**, **Sản phẩm liên quan** và **Giá tăng dần**.
- Phân nhóm rõ ràng giữa **Cùng sản phẩm / cùng model** và **Sản phẩm thay thế tương đương**, tự động lọc bỏ phụ kiện không liên quan và tính mức giá rẻ hơn.
- Tính năng gợi ý mở rộng chỉ hoạt động khi người dùng **chủ động bật** trong Cài đặt; chỉ sử dụng thông tin công khai của sản phẩm đang xem (tên, giá, mã sản phẩm/shop), không gửi cookie hay lịch sử đơn hàng.

### 4. Thống kê đánh giá theo phân loại
- Quét nhận xét trực tiếp trên trang sản phẩm Shopee để thống kê số lượng, tỷ lệ `%` và điểm sao trung bình theo từng phân loại/màu sắc.
- Tự động gợi ý phân loại được đánh giá cao nhất và hỗ trợ xuất dữ liệu `CSV` / `JSON`.

### 5. Theo dõi biến động giá & Nhãn thông minh trên lưới tìm kiếm
- Lưu sản phẩm vào danh sách theo dõi, đặt **giá mục tiêu** và nhận thông báo trình duyệt khi giá giảm chạm ngưỡng.
- Hiển thị nhãn trực tiếp trên trang tìm kiếm Shopee: *Đã mua*, *Đang theo dõi*, *Giá tốt nhất*, *Nghi giảm ảo*.

### 6. Trải nghiệm linh hoạt & Xuất báo cáo
- Hỗ trợ đầy đủ **Popup**, **Chrome Side Panel**, bảng phân tích nhúng trực tiếp dưới trang sản phẩm và widget nổi thu gọn.
- Giao diện **Light Mode / Dark Mode**, song ngữ **Tiếng Việt / English**, hỗ trợ xuất thẻ ảnh báo cáo `PNG`.

---

## Cài đặt

### Cách 1: Cài đặt từ Chrome Web Store (Khuyên dùng)
1. Truy cập trang chính thức: [**Thống Kê Sộp Pe trên Chrome Web Store**](https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo).
2. Nhấn **Thêm vào Chrome (Add to Chrome)** để cài đặt và nhận cập nhật tự động.

### Cách 2: Tự build và cài đặt bản phát triển (Load Unpacked)

**Yêu cầu môi trường:**
- Node.js `>= 20`
- npm `>= 10`
- Google Chrome / trình duyệt nhân Chromium `>= 114`

```bash
# 1. Cài đặt thư viện phụ thuộc
npm install

# 2. Kiểm tra kiểu TypeScript
npm run typecheck

# 3. Build bản chạy unpacked vào thư mục dist/
npm run build

# 4. (Tùy chọn) Kiểm tra hợp lệ MV3/bảo mật và đóng gói file .zip vào release/
npm run package
```

Sau khi build xong:
1. Mở `chrome://extensions/` trên Google Chrome.
2. Bật **Chế độ dành cho nhà phát triển (Developer mode)**.
3. Nhấn **Tải tiện ích đã giải nén (Load unpacked)** và chọn thư mục `dist/`.

---

## Kiến trúc mã nguồn

```text
├── public/
│   ├── manifest.json         # Cấu hình Chrome Extension Manifest V3
│   ├── _locales/             # Tập tin ngôn ngữ mặc định (vi / en)
│   └── icon/                 # Bộ icon tiện ích (16/32/48/96/128)
├── src/
│   ├── background/           # Service worker: quét đơn hàng, đánh giá, theo dõi giá
│   ├── content/              # Content scripts trên shopee.vn (bảng PDP, nhãn lưới, widget, bridge)
│   ├── offscreen/            # Offscreen document hỗ trợ quét lịch sử đơn hàng dài ổn định
│   ├── entries/              # Điểm khởi chạy giao diện Popup & Side Panel
│   ├── shared/               # Kiểu dữ liệu, bộ phân tích deal/review, bộ lọc so sánh, lưu trữ, i18n
│   └── ui/                   # Giao diện React (Tổng quan, Đơn hàng, Theo dõi giá, Đánh giá, Cài đặt)
├── scripts/                  # Script build và kiểm tra đóng gói phát hành
├── docs/screenshots/store/   # Ảnh chụp màn hình chính thức trên Chrome Web Store
├── package.json
├── LICENSE
├── README.md                 # Tài liệu tiếng Việt (mặc định)
└── README.en.md              # Tài liệu tiếng Anh
```

---

## Quyền truy cập & Bảo mật

| Quyền (`manifest.json`) | Mục đích sử dụng thực tế |
| --- | --- |
| `activeTab` | Kiểm tra tab hiện tại có phải trang sản phẩm Shopee khi người dùng thao tác lấy trang |
| `sidePanel` | Hiển thị bảng điều khiển mở rộng trong Chrome Side Panel |
| `storage` | Lưu cài đặt người dùng (ngôn ngữ, giao diện, ngân sách tháng, lịch sử cấu hình) cục bộ |
| `cookies` | Chỉ đọc thời hạn hết hạn (`expirationDate`) của phiên `shopee.vn` để cảnh báo sắp hết hạn; **không lưu hay gửi giá trị cookie** |
| `notifications` | Thông báo khi quét xong đơn hàng, chạm ngưỡng ngân sách hoặc giá giảm đạt mục tiêu |
| `alarms` | Lên lịch kiểm tra giá định kỳ (`1h` / `6h` / `24h`) cho danh sách sản phẩm đang theo dõi |
| `offscreen` | Chạy tác vụ quét dữ liệu nền ổn định ngay cả khi người dùng đóng Popup |
| `declarativeNetRequestWithHostAccess` | Gỡ header chặn frame chỉ trên `sub_frame` cục bộ thuộc `shopee.vn` phục vụ `offscreen` |

- **Lưu trữ 100% cục bộ:** Dữ liệu đơn hàng, lịch sử giá và danh sách theo dõi nằm hoàn toàn trong `IndexedDB` (`shopee_statics_db`) và `chrome.storage.local` trên máy của bạn.
- **Minh bạch liên kết ưu đãi:** Mọi đề xuất sản phẩm mở rộng đều yêu cầu người dùng bật cho phép trước, gắn nhãn minh bạch và chỉ mở liên kết khi người dùng chủ động nhấn **Xem ưu đãi**.
- **An toàn tài khoản:** Không sử dụng tiện ích cho tài khoản không thuộc quyền sở hữu của bạn; không đính kèm cookie hoặc dữ liệu đơn hàng cá nhân khi báo lỗi.

---

## Phát triển & Xử lý sự cố

| Hiện tượng | Nguyên nhân khả dĩ & Hướng xử lý |
| --- | --- |
| Không tải được tiện ích | Đảm bảo chọn thư mục `dist/` sau khi chạy `npm run build` (không chọn thư mục gốc) |
| Trang không được hỗ trợ | Mở đúng tên miền `shopee.vn` và tải lại trang |
| Lỗi `HTTP 401/403` hoặc yêu cầu xác minh | Đăng nhập lại tài khoản Shopee bình thường và hoàn tất xác minh trên trang |
| Lỗi `HTTP 429` (giới hạn tần suất) | Tạm dừng quét và thử lại sau ít phút |
| Không thấy dữ liệu sau khi đóng Popup | Mở lại Popup hoặc Side Panel; dữ liệu đã quét được lưu tự động trong `IndexedDB` |

---

## Đóng góp

Hoan nghênh các đóng góp cải thiện phân tích đơn hàng, giao diện, khả năng tiếp cận, bản địa hóa và tối ưu hiệu năng:
1. Mở [GitHub Issue](https://github.com/lowji194/Shopee-statistics/issues) để trao đổi về lỗi hoặc đề xuất cải tiến.
2. Fork repository và tạo nhánh làm việc riêng.
3. Chạy `npm run typecheck` và `npm run build` để đảm bảo không lỗi trước khi gửi Pull Request.

---

## Tác giả, Hỗ trợ & Giấy phép

- **Cài đặt chính thức:** [Chrome Web Store — Thống Kê Sộp Pe](https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo)
- **Tác giả:** [Nguyễn Thế Lợi (`lowji194`)](https://github.com/lowji194)
- **Website:** [theloi.io.vn](https://theloi.io.vn/)
- **Blog kỹ thuật:** [blog.theloi.io.vn](https://blog.theloi.io.vn/)
- **Chính sách quyền riêng tư:** [theloi.io.vn/privacy-policy](https://theloi.io.vn/privacy-policy/)
- **Báo lỗi & Góp ý:** [GitHub Issues](https://github.com/lowji194/Shopee-statistics/issues)

Mã nguồn mở trong kho lưu trữ này được phát hành theo giấy phép [MIT License](LICENSE). Dự án hoạt động độc lập, không liên kết hoặc được bảo trợ bởi Shopee hay Google.

<p align="center">
  <a href="https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo"><strong>Cài đặt Thống Kê Sộp Pe trên Chrome Web Store</strong></a>
</p>

---

## ☕ Buy me a coffee

If you find this project useful, consider buying me a coffee to support its maintenance and development. Thank you!

<p align="center">
  <a href="https://theloi.io.vn/pay/"><img src="https://raw.githubusercontent.com/lowji194/lowji194/main/assets/donate-qr.svg" width="260" alt="Donate — scan the QR code"></a>
</p>
<p align="center">
  <sub>Support via <strong>PayPal</strong> (<code>theloi194@gmail.com</code>) · <strong>VietinBank</strong> (<code>0963159294</code>) · <strong>USDT BEP20</strong> — <a href="https://theloi.io.vn/pay/">theloi.io.vn/pay</a></sub>
</p>

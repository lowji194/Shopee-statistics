<p align="center">
  <img src="public/icon/128.png" width="112" alt="Thống Kê Sộp Pe logo">
</p>

<h1 align="center">Thống Kê Sộp Pe — Shopee Statistics</h1>

<p align="center"><strong>Understand your shopping history. Spot fake discounts. Shop smarter on Shopee.</strong></p>
<p align="center">A Chrome Extension (Manifest V3) for Shopee spending analytics, fake-discount radar, shop trust scoring, variant review breakdown, and price drop alerts — processed <strong>100% locally</strong> in your browser.</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo"><img alt="Available on Chrome Web Store" src="https://img.shields.io/badge/Chrome_Web_Store-Install_latest_version-EE4D2D?style=for-the-badge&logo=googlechrome&logoColor=white"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-0F766E?style=for-the-badge"></a>
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-2563eb?style=flat-square&logo=googlechrome&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.x-3178c6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-0ea5e9?style=flat-square&logo=react&logoColor=white">
  <img alt="Vite 6" src="https://img.shields.io/badge/Vite-6-7c3aed?style=flat-square&logo=vite&logoColor=white">
  <img alt="Local Processing" src="https://img.shields.io/badge/Processing-100%25_Local-16A34A?style=flat-square">
</p>

<p align="center">
  <a href="./README.md">Tiếng Việt</a> · <strong>English</strong>
</p>

<p align="center">
  <a href="#screenshots">Screenshots</a> ·
  <a href="#key-features">Features</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#project-structure">Architecture</a> ·
  <a href="#permissions-and-privacy">Permissions & Privacy</a> ·
  <a href="#development--troubleshooting">Development</a> ·
  <a href="https://github.com/lowji194/Shopee-statistics/issues">Support</a>
</p>

---

> [!IMPORTANT]
> **Install the latest version at the Chrome Extension Store:** Download and receive official automatic updates via [**Chrome Web Store — Thống Kê Sộp Pe**](https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo).
> This public repository provides the open-source Community edition (MIT) for transparency and local builds; certain commercial/private modules in the official Store release are not included here.

---

## Overview

**Thống Kê Sộp Pe** helps shoppers on `shopee.vn` understand their personal purchase history without manually collecting receipts or maintaining spreadsheets. Originally started as a browser console script, the project has evolved into a full-featured Chromium Manifest V3 extension built with React and TypeScript.

All order records, price history, and analytics are stored and computed **locally inside your browser** (`IndexedDB` & `chrome.storage.local`). Shopee cookies and personal order history are never sent to third-party servers.

---

## Screenshots

Official preview images from the **Chrome Web Store** listing:

<p align="center">
  <a href="https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo">
    <img src="docs/screenshots/store/store-01.png" width="100%" alt="Thống Kê Sộp Pe — Official Chrome Web Store preview">
  </a>
</p>

| Analytics & Price Tracking | Product Insights & Reviews |
| :---: | :---: |
| ![Store preview 2](docs/screenshots/store/store-02.png) | ![Store preview 3](docs/screenshots/store/store-03.png) |
| **Variant Stats & Filters** | **Side Panel & Theme Customization** |
| ![Store preview 4](docs/screenshots/store/store-04.png) | ![Store preview 5](docs/screenshots/store/store-05.png) |

<p align="center">
  <a href="https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo"><strong>Get Thống Kê Sộp Pe on the Chrome Web Store →</strong></a>
</p>

---

## Key Features

### 1. Shopping Finance Profile & Voucher Efficiency
- Summarizes **net spending**, **voucher savings**, optimization rate (`%`), and average cost per order/item.
- Interactive **monthly** and **per-shop** spending charts with flexible date range filters.
- Configurable **monthly budget** with automatic browser alerts at `80%` and `100%` thresholds.

### 2. Fake-Discount Radar & Shop Trust Score (`0–100`)
- Records local price history across product visits and scheduled price checks.
- Flags inflated anchor discounts by comparing current listing prices against observed historical selling prices.
- Calculates a **Shop Trust Score (`0–100`)** directly on product pages using response rate, seller ratings, store age, and Mall/Preferred badges.

### 3. Price Comparison & Similar Product Suggestions (Opt-in)
- Supports 3 modes directly on product pages and inside Popup/Side Panel: **Compare Prices**, **Related Products**, and **Price Low to High**.
- Separates **Same product / same model** from **Equivalent alternatives**, filters out unrelated accessories, and highlights verified savings.
- Extended recommendations only run after **explicit user opt-in**, using only public viewed-product metadata (title, price, item/shop IDs) — never cookies or order history.

### 4. Variant-Level Review Breakdown
- Scans product reviews directly on Shopee to compute counts, percentages (`%`), and average star ratings per variant/color.
- Highlights the highest-rated variant and exports full breakdown data to `CSV` / `JSON`.

### 5. Price Watch & Smart Search Grid Badges
- Track target prices on any Shopee listing and receive browser notifications when prices drop to your target.
- Inline search grid pills: *Purchased*, *Watching*, *Best Price*, and *Possible Fake Discount*.

### 6. Flexible Workspace & Report Export
- Supports **Popup**, **Chrome Side Panel**, inline product page analytics panel, and a collapsible floating widget.
- **Light / Dark Mode**, bilingual **Vietnamese / English**, and one-click `PNG` summary report cards.

---

## Installation

### Option 1: Install from the Chrome Web Store (Recommended)
1. Visit the official listing: [**Thống Kê Sộp Pe on Chrome Web Store**](https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo).
2. Click **Add to Chrome** for one-click installation and automatic updates.

### Option 2: Build from Source (Load Unpacked)

**Prerequisites:**
- Node.js `>= 20`
- npm `>= 10`
- Google Chrome / Chromium `>= 114`

```bash
# 1. Install dependencies
npm install

# 2. Run TypeScript type check
npm run typecheck

# 3. Build unpacked extension into dist/
npm run build

# 4. (Optional) Validate MV3/security checks and package release/*.zip
npm run package
```

Then in Chrome:
1. Open `chrome://extensions/`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the generated `dist/` directory.

---

## Project Structure

```text
├── public/
│   ├── manifest.json         # Chrome Extension Manifest V3 configuration
│   ├── _locales/             # Default extension locales (vi / en)
│   └── icon/                 # Extension icon set (16/32/48/96/128)
├── src/
│   ├── background/           # Service worker: order/review scanners, price watch
│   ├── content/              # Content scripts on shopee.vn (inline PDP panel, grid badges, widget, bridge)
│   ├── offscreen/            # Offscreen document for reliable long order scans
│   ├── entries/              # Popup & Side Panel React entry points
│   ├── shared/               # Types, deal/review analyzers, comparison matcher, storage, i18n
│   └── ui/                   # React UI (Overview, Orders, Price Watch, Reviews, Settings)
├── scripts/                  # Build and release verification scripts
├── docs/screenshots/store/   # Official Chrome Web Store preview screenshots
├── package.json
├── LICENSE
├── README.md                 # Vietnamese documentation (default)
└── README.en.md              # English documentation
```

---

## Permissions and Privacy

| Permission (`manifest.json`) | Actual Purpose |
| --- | --- |
| `activeTab` | Checks whether the active tab is a Shopee product page when triggered by the user |
| `sidePanel` | Renders the expanded analytics workspace in Chrome Side Panel |
| `storage` | Stores user preferences (language, theme, monthly budget, config) locally |
| `cookies` | Reads only `expirationDate` metadata of `shopee.vn` session cookies to warn before expiry; **never stores or transmits cookie values** |
| `notifications` | Sends browser alerts for completed scans, budget thresholds, and price drops |
| `alarms` | Schedules periodic price checks (`1h` / `6h` / `24h`) for tracked items |
| `offscreen` | Keeps long order-history scans running reliably even if the popup is closed |
| `declarativeNetRequestWithHostAccess` | Strips frame-blocking headers strictly on local `shopee.vn` `sub_frame` contexts for `offscreen` |

- **100% Local Storage:** Order records, price history, and watchlists stay inside `IndexedDB` (`shopee_statics_db`) and `chrome.storage.local`.
- **Affiliate Transparency:** Extended product suggestions require explicit opt-in, display clear disclosure labels, and only open links when you click **View deal**.
- **Account Safety:** Only use this extension on accounts you own or are authorized to access. Never attach cookies or private order data to issue reports.

---

## Development & Troubleshooting

| Symptom | Likely Cause & Next Step |
| --- | --- |
| Cannot load unpacked extension | Select the generated `dist/` folder after `npm run build` (not the repo root) |
| Unsupported website | Open `shopee.vn` and refresh the page |
| `HTTP 401/403` or verification prompt | Sign in normally on Shopee and complete verification |
| `HTTP 429` rate limit | Pause scanning and retry after a few minutes |
| Report disappears after closing popup | Reopen Popup or Side Panel; scanned data persists automatically in `IndexedDB` |

---

## Contributing

Contributions for order analytics, UI/UX, accessibility, localization, and performance are welcome:
1. Open a [GitHub Issue](https://github.com/lowji194/Shopee-statistics/issues) to discuss a bug or improvement.
2. Fork the repository and create a focused feature branch.
3. Run `npm run typecheck` and `npm run build` before submitting a Pull Request.

---

## Author, Support & License

- **Official Install:** [Chrome Web Store — Thống Kê Sộp Pe](https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo)
- **Developer:** [Nguyen The Loi (`lowji194`)](https://github.com/lowji194)
- **Website:** [theloi.io.vn](https://theloi.io.vn/)
- **Tech Blog:** [blog.theloi.io.vn](https://blog.theloi.io.vn/)
- **Privacy Policy:** [theloi.io.vn/privacy-policy](https://theloi.io.vn/privacy-policy/)
- **Issue Tracker:** [GitHub Issues](https://github.com/lowji194/Shopee-statistics/issues)

This open-source repository is licensed under the [MIT License](LICENSE). This project is independent and is not affiliated with or endorsed by Shopee or Google.

<p align="center">
  <a href="https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo"><strong>Get Thống Kê Sộp Pe on the Chrome Web Store</strong></a>
</p>

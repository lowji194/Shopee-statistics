<div align="center">

# Thống Kê Sộp Pe (Shopee Statics)

**Shopee personal spending analytics, fake-discount radar, shop trust scoring, and price tracking — processed 100% locally in your browser**

[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-2563eb?style=flat-square&logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/mv3/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-0ea5e9?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6-7c3aed?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)

[Tiếng Việt](./README.md) · **English**

</div>

> [!IMPORTANT]
> **Install the latest version at the Chrome Extension Store** — Search for **Thống Kê Sộp Pe** on the Chrome Web Store for official automatic updates.

---

## Overview

**Thống Kê Sộp Pe** is a Chrome Extension (Manifest V3) built for shoppers on `shopee.vn`. It aggregates personal order spending, evaluates whether a discount is genuine, scores seller trustworthiness, breaks down product reviews by variant, and tracks price drops over time.

All order records, price history, and analytics are stored and computed **locally in your browser** (`IndexedDB` & `chrome.storage.local`), without transmitting Shopee cookies or personal purchase history to third-party servers.

---

## Key Features

### 1. Shopping Finance Profile & Voucher Efficiency
- Summarizes net spending, voucher savings, optimization rate (%), and average cost per order/item.
- Interactive monthly and per-shop charts with flexible date range filters.
- Configurable monthly budget with browser alerts at `80%` and `100%` thresholds.

### 2. Fake-Discount Radar & Shop Trust Score (0–100)
- Records local price history across product visits and scheduled price checks.
- Flags inflated anchor discounts based on observed historical selling prices.
- Scores seller reliability (`0–100`) directly on product pages using response rate, shop ratings, store age, and Mall/Preferred badges.

### 3. Price Comparison & Similar Product Suggestions (Opt-in)
- Supports 3 modes directly on product pages and inside Popup/Side Panel: **Compare Prices**, **Related Products**, and **Price Low to High**.
- Separates **Same product / same model** from **Equivalent alternatives**, filters out unrelated accessories, and highlights verified savings.
- Optional extended recommendations only run after explicit user opt-in and only send public viewed-product metadata (title, price, item/shop IDs) — never cookies or order history.

### 4. Variant-Level Review Breakdown
- Scans product reviews on Shopee to calculate counts, percentages, and average star ratings per variant/color.
- Highlights the top-rated variant and exports full data to `CSV` / `JSON`.

### 5. Price Watch & Search Grid Badges
- Track target prices on any Shopee listing and receive browser notifications on price drops.
- Inline search grid pills: *Purchased*, *Watching*, *Best Price*, and *Possible Fake Discount*.

### 6. Flexible Workspace
- Supports **Popup**, **Chrome Side Panel**, inline product page analytics panel, and a collapsible floating widget.
- **Light / Dark Mode**, bilingual **Vietnamese / English**, and one-click `PNG` summary report cards.

---

## Project Structure

```text
src/
├── background/         # Service worker: order/review scanners, price watch, product insights
├── content/            # Content scripts on shopee.vn (inline PDP panel, grid badges, widget, bridge)
├── offscreen/          # Offscreen document for reliable long scans when popup closes
├── entries/            # Popup & Side Panel React entry points
├── shared/             # Types, deal/review analyzers, comparison matcher, storage, i18n
└── ui/                 # React UI (Overview, Orders, Price Watch, Reviews, Settings)
```

---

## Setup & Development

### Prerequisites
- Node.js `>= 20`
- npm `>= 10`
- Google Chrome `>= 114`

### Commands

```bash
# Install dependencies
npm install

# Run TypeScript type check
npm run typecheck

# Build unpacked extension into dist/
npm run build

# Build, run MV3/locale/security checks, and create release/*.zip
npm run package
```

### Load Unpacked in Chrome
1. Run `npm run build` to generate `dist/`.
2. Open `chrome://extensions/` in Google Chrome.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the `dist/` directory.

---

## Privacy & Security

- **Local-First Storage:** Orders, price history, and watchlists stay in `IndexedDB` (`shopee_statics_db`) and `chrome.storage.local`.
- **Safe Session Monitoring:** Reads only `expirationDate` metadata of `shopee.vn` session cookies to warn before expiry; cookie values/tokens are never stored, logged, or transmitted.
- **Explicit User Control:** Recommendation toggles and consent controls live in **Settings**; affiliate offer links are only resolved and opened on explicit user click.

---

## Author & Contact

- **Author:** Nguyễn Thế Lợi — Software & AI Systems Engineer
- **Website:** https://theloi.io.vn/
- **Tech Blog:** https://blog.theloi.io.vn/
- **Privacy Policy:** https://theloi.io.vn/privacy-policy/

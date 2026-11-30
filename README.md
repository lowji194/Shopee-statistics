<p align="center">
  <img src="icons/128.png" width="112" alt="Shopee Statistics logo">
</p>

<h1 align="center">Shopee Statistics</h1>

<p align="center"><strong>Understand your shopping history. Make more informed purchasing decisions.</strong></p>
<p align="center">A browser extension for Shopee spending analytics, with an open-source Community Edition and a full-featured Chrome Web Store release.</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo"><img alt="Available on Chrome Web Store" src="https://img.shields.io/badge/Chrome_Web_Store-Install_extension-EE4D2D?style=for-the-badge&amp;logo=googlechrome&amp;logoColor=white"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-0F766E?style=for-the-badge"></a>
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-4285F4">
  <img alt="Community version 1.0.0" src="https://img.shields.io/badge/Community-v1.0.0-EE4D2D">
  <img alt="No build required" src="https://img.shields.io/badge/Build-Not_required-64748B">
  <img alt="Local processing" src="https://img.shields.io/badge/Processing-Local-16A34A">
</p>

<p align="center">
  <a href="#screenshots">Screenshots</a> ·
  <a href="#edition-comparison">Compare editions</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#community-edition">Community features</a> ·
  <a href="#development">Development</a> ·
  <a href="https://github.com/lowji194/Shopee-statistics/issues">Support</a>
</p>

---

## Overview

Shopee Statistics helps shoppers understand their purchase history without manually collecting receipts or maintaining spreadsheets. The project began as a browser console script and has evolved into a Chromium Manifest V3 extension.

This repository contains the **Community Edition**, a deliberately lightweight, dependency-free implementation of completed-order analytics. It is distributed under the MIT license and can be inspected, installed and modified locally.

The separately maintained [Chrome Web Store release — Thống Kê Sộp Pe / Shopee Analytics](https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo) provides a broader shopping analytics experience for Shopee Vietnam, including deal evaluation, review insights and price monitoring. The Store listing describes version 1.1.0 as of November 29, 2026; the source in this repository is Community v1.0.0.

> [!IMPORTANT]
> The Store release and this repository are different editions. Installing this source does not unlock or reproduce the advanced features of the Store release. No private implementation, licensing system or premium modules are included here.

## Screenshots

### Published Chrome Web Store edition

The following five images come directly from the official listing of this project. They illustrate the **Store edition**, not the smaller Community interface. Full-size 1280 × 800 assets are stored locally in this repository; [image provenance](docs/screenshots/store/sources.json) records their original URLs.

<p align="center">
  <a href="https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo"><img src="docs/screenshots/store/store-01.png" width="100%" alt="Shopee Analytics — official Chrome Web Store preview 1"></a>
</p>

| Store preview 2 | Store preview 3 |
| :---: | :---: |
| ![Official store screenshot 2](docs/screenshots/store/store-02.png) | ![Official store screenshot 3](docs/screenshots/store/store-03.png) |
| **Store preview 4** | **Store preview 5** |
| ![Official store screenshot 4](docs/screenshots/store/store-04.png) | ![Official store screenshot 5](docs/screenshots/store/store-05.png) |

[View the original listing and install the Store edition](https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo)

## Edition comparison

| Capability | Community source | Chrome Web Store release* |
| --- | :---: | :---: |
| Completed-order spending summary | Yes | Yes |
| Purchased quantities and estimated savings | Yes | Yes |
| Monthly spending breakdown | Yes | Yes |
| English interface | Yes | Yes |
| Vietnamese localization | Not included | Listed |
| Voucher and budget analytics | Not included | Listed |
| Shop-level analytics and trust scoring | Not included | Listed |
| Suspicious discount detection | Not included | Listed |
| Product-variant review statistics | Not included | Listed |
| Price tracking and target-price alerts | Not included | Listed |
| Shopping search-grid labels | Not included | Listed |
| Session-expiry metadata display | Not included | Listed |
| Side panel and PNG/CSV/JSON reports | Not included | Listed |
| Local persistent order and price history | Not included | Listed |
| Complete source in this repository | Yes | No |

*Store features are summarized from the published listing, not independently tested in this repository. Availability may depend on the installed version and applicable feature access conditions.

## Community Edition

### 1. Personal spending overview

The report summarizes completed orders for the signed-in shopper:

- **Total spent:** estimated net order spending, excluding recognized full refunds and allocating partial refunds proportionally.
- **Completed orders:** number of unique included orders, excluding orders where all recognized items were refunded.
- **Items purchased:** total quantity of recognized non-refunded items, not simply the number of product listings.
- **Estimated savings:** non-negative difference between recorded original item prices and estimated net spending.
- **Monthly spending:** chronological totals grouped by available order timestamps.

### 2. On-demand order scanning

The scanner runs only after the user clicks **Scan orders**. It retrieves pages from the active Shopee storefront using the browser's normal signed-in session. It deduplicates orders, reports the current scanned count, and returns an error rather than presenting an intentionally incomplete report if the scan hits its safety limit.

The current implementation requests pages of 20 orders, waits 500 ms between pages, applies a 30-second request timeout and caps scanning at 250 pages. Repeated offsets, HTTP failures and invalid response structures stop the scan.

### 3. Lightweight interface

The popup uses plain HTML, CSS and JavaScript modules. It supports English labels, system-driven light/dark appearance, currency-aware formatting, accessible status messages and a clear-report action. It requires no frontend framework, bundler, external scripts or paid activation.

### 4. Local data processing

Order responses are normalized and aggregated in the active browser context. The Community Edition does not save purchase history in persistent storage, send reports to a third-party server or collect authentication tokens. Closing the popup discards its report; keep the popup open during scanning.

## Installation

### Option A — Chrome Web Store (recommended for regular shoppers)

1. Open the [official Shopee Analytics listing](https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo).
2. Click **Add to Chrome** and review the permissions.
3. Pin the extension from the browser toolbar.
4. Visit Shopee Vietnam and sign in with your own account.

This installs the separately published Store edition. Its interface, available features and supported markets may differ from the instructions for Community below.

### Option B — Install Community from source

**Requirements:** Chrome 114 or later, or a compatible Chromium browser supporting the required MV3 APIs.

```bash
git clone https://github.com/lowji194/Shopee-statistics.git
cd Shopee-statistics
```

Alternatively, [download the Community source ZIP](https://github.com/lowji194/Shopee-statistics/archive/refs/heads/main.zip) and extract it to a permanent directory.

1. Open `chrome://extensions` (or `edge://extensions` on Microsoft Edge).
2. Enable **Developer mode**.
3. Select **Load unpacked**.
4. Choose the repository root containing `manifest.json`.
5. Pin **Shopee Statistics** from the extensions menu.

No npm install or compilation is necessary to load the extension. To update an unpacked copy, update the files and click Reload in the extension management page.

## Usage — Community

| Step | Action | Expected result |
| --- | --- | --- |
| 1 | Open your normal Shopee storefront | A recognized shopping domain is active |
| 2 | Sign in through Shopee | Normal authenticated shopping session |
| 3 | Open Shopee Statistics | Completed-orders panel |
| 4 | Click Scan orders | Progress shows the number of scanned orders |
| 5 | Keep the popup open until completion | Summary cards and monthly breakdown |
| 6 | Review or clear the report | Results remain only in the open popup |

If verification is required, complete it on Shopee itself. Do not attempt to bypass service access controls or rate limits.

## Market compatibility

The Community scanner includes host detection and currency formatting for the following storefronts. Its underlying order-response model originates from Shopee Vietnam.

| Market | Storefront | Currency | Status |
| --- | --- | --- | --- |
| Vietnam | shopee.vn | VND | Original implementation target |
| Indonesia | shopee.co.id | IDR | Experimental |
| Thailand | shopee.co.th | THB | Experimental |
| Philippines | shopee.ph | PHP | Experimental |
| Malaysia | shopee.com.my | MYR | Experimental |
| Singapore | shopee.sg | SGD | Experimental |
| Taiwan | shopee.tw | TWD | Experimental |
| Brazil | shopee.com.br | BRL | Experimental |

Host recognition is not proof of live API compatibility. Each storefront may differ in response schema, authentication requirements, currency scaling or order status codes. Full end-to-end compatibility has not been verified for all markets, including the current Community build against a live Vietnam account.

## Architecture

```mermaid
flowchart TD
    A[Community popup] --> B[User starts scan]
    B --> C[Active signed-in Shopee tab]
    C --> D[Paginated completed-order responses]
    D --> E[Normalize and deduplicate]
    E --> F[Local statistics module]
    F --> G[Summary cards and monthly report]
    D --> H[Progress or error status]
    H --> A
```

The popup coordinates the scan, receives normalized order data and renders the resulting report. There is no separate backend service.

### Calculation model

The current statistics module divides raw monetary values by 100,000, following the original response format. For partially refunded orders, it allocates the order net total in proportion to the remaining items' recorded line prices. Savings are estimated using original price multiplied by quantity, less allocated net spending, with a minimum of zero.

Monthly totals use available shipping/tracking timestamps interpreted in local browser time. Orders without a valid timestamp can contribute to the overall total but not to a monthly bucket.

These calculations are useful for personal estimates but are not accounting records. Shipping, voucher allocations, refunds and market-specific price units may make the results differ from actual payment statements.

### Project structure

```text
Shopee-statistics/
├── manifest.json               # Chromium MV3 configuration
├── popup.html                  # Community report markup
├── popup.css                   # Responsive light/dark styling
├── icons/                      # Extension icon sizes
├── src/
│   ├── popup.js                 # Scan orchestration and rendering
│   ├── scanner.js               # Order pagination and normalization
│   └── stats.js                 # Spending aggregation
├── tests/
│   └── stats.test.js            # Statistics regression tests
├── docs/screenshots/store/      # Published Store screenshots and source URLs
├── package.json                 # Node.js test command
├── LICENSE                      # MIT license
└── README.md
```

## Permissions and privacy

| Community permission | Purpose |
| --- | --- |
| `activeTab` | Access the current tab when the user invokes the extension |
| `scripting` | Run the on-demand scanner in that tab |

The Community manifest does not request persistent host permissions, cookies, storage or background alarms. It does not read token values or transmit the report to external analytics services. The Store edition has its own permissions and privacy disclosures; review those independently.

Use the extension only on accounts you own or are authorized to access. Never publish private orders, account identifiers, cookies or session data in issue reports.

## Development

### Requirements

- A currently supported Node.js LTS version (Node.js 20+ recommended for the test runner).
- A Chromium browser for manual extension testing.
- Git.

### Local verification

```bash
npm test
node --check src/scanner.js
node --check src/stats.js
node --check src/popup.js
```

The built-in tests cover empty histories, quantities, discounts and refund allocation. They do not exercise a live Shopee account or verify all storefronts.

For browser testing, load the unpacked extension, open the popup and use its developer tools to inspect sanitized errors. Verify the idle, scanning, completed, empty and error states. Test market-specific schemas with authorized, anonymized or synthetic fixtures.

## Troubleshooting

| Symptom | Likely cause or next step |
| --- | --- |
| Extension cannot be loaded | Select the directory containing manifest.json; check browser compatibility |
| Unsupported website | Open one of the recognized storefront domains |
| HTTP 401/403 or verification prompt | Sign in normally and complete verification on Shopee |
| HTTP 429 or service throttling | Stop and retry later; respect service limits |
| Unexpected order response | The upstream schema may have changed |
| Repeated page / scan limit reached | The scanner stopped rather than report incomplete totals |
| No dated orders found | Valid timestamps were unavailable |
| Incorrect currency or totals | Check market-specific price units, discounts and refunds |
| Report disappears | The Community popup does not persist reports |

Include the browser version, storefront, extension version and a sanitized reproduction when reporting an issue.

## Roadmap and contributions

Community contributions are welcome for basic order analytics, accessibility, localization, test coverage and market compatibility. Advanced Store features are outside the scope of this public edition.

1. Open a [GitHub issue](https://github.com/lowji194/Shopee-statistics/issues) to discuss a reproducible problem or improvement.
2. Fork the repository and create a focused branch.
3. Add or update relevant tests.
4. Run npm test and submit a pull request describing the change.

Never include actual customer records, private credentials, private source code or personal browsing data.

## Support and contact

- **Install:** [Chrome Web Store](https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo)
- **Developer:** [Nguyen The Loi / lowji194](https://github.com/lowji194)
- **Website:** [theloi.io.vn](https://theloi.io.vn/)
- **Issues:** [GitHub issue tracker](https://github.com/lowji194/Shopee-statistics/issues)
- **Store privacy policy:** [theloi.io.vn/privacy-policy](https://theloi.io.vn/privacy-policy/)

If you find this project useful, consider leaving a star, sharing feedback or supporting its maintenance.

## License and disclaimer

The Community source is licensed under the [MIT License](LICENSE). The official Store screenshots are included as product illustrations; the separate Store implementation is not distributed here.

Shopee and Chrome are trademarks of their respective owners. This independent project is not affiliated with or endorsed by Shopee or Google. It relies on changing, unofficial order interfaces; functionality and accuracy are not guaranteed.

<p align="center"><a href="https://chromewebstore.google.com/detail/kjpbkmpjjjeibjbcdaojpiigehdplogo"><strong>Get Shopee Analytics on the Chrome Web Store</strong></a></p>

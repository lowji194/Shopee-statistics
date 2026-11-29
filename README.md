# Shopee Statistics

<p align="center"><img src="icons/128.png" alt="Shopee Statistics icon" width="96"></p>

[![Manifest](https://img.shields.io/badge/Manifest-V3-ee4d2d)](manifest.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**Community Edition — understand your own Shopee spending without spreadsheets or console scripts.**

A lightweight, dependency-free Chromium extension that summarizes completed purchases from a signed-in Shopee tab. The current edition replaces the legacy JavaScript bookmarklet.

## Features

| Metric | Meaning |
| --- | --- |
| Total spent | Estimated net amount for completed purchases |
| Completed orders | Count of included orders |
| Items purchased | Sum of quantities, excluding recognized refunded items |
| Estimated savings | Difference between recorded original prices and estimated spending |
| Monthly spending | Totals grouped by available order timestamps |

The popup provides scan progress, English labels, light/dark styling and a clear-report action. Advanced product research, review audits, price monitoring, licensing and payment integrations are not included.

## Installation

**Requirements:** Chrome 114 or later, or a compatible Chromium browser, and your own signed-in Shopee account.

```bash
git clone https://github.com/lowji194/Shopee-statistics.git
```

Alternatively download the repository as a ZIP and extract it. Open chrome://extensions, enable Developer mode, select Load unpacked, and choose the folder containing manifest.json. No build step is required.

## How to use

1. Open your normal Shopee website and sign in.
2. Click Shopee Statistics in the extension toolbar.
3. Select Scan orders and keep the popup open.
4. Review the totals and monthly breakdown after the scan completes.
5. Select Clear report to remove the displayed results.

The scanner stops if the service returns an unexpected response, repeats pagination or exceeds the scan limit. It does not intentionally display an incomplete total as a complete report.

## Market compatibility

| Storefront | Currency |
| --- | --- |
| shopee.vn | VND |
| shopee.co.id | IDR |
| shopee.co.th | THB |
| shopee.ph | PHP |
| shopee.com.my | MYR |
| shopee.sg | SGD |
| shopee.tw | TWD |
| shopee.com.br | BRL |

Host recognition and currency formatting are implemented for these markets. The scanner was adapted from the Vietnam implementation; live compatibility in each market has not been verified. Different order schemas or price units can affect accuracy.

## Architecture

```text
Extension popup
  -> active Shopee tab (on-demand scan)
  -> normalized completed orders
  -> local statistics calculation
  -> report in popup
```

| File | Responsibility |
| --- | --- |
| manifest.json | MV3 configuration and permissions |
| popup.html / popup.css | Report interface |
| src/popup.js | User actions and report rendering |
| src/scanner.js | Order pagination and normalization |
| src/stats.js | Spending and quantity aggregation |
| tests/stats.test.js | Statistics regression tests |

## Privacy

The extension requests activeTab and scripting only. It uses the existing browser session to read order data in the active tab on request. It does not collect login credentials, transmit reports to third parties or store purchase history persistently. Closing the popup discards its displayed report.

## Development

Install Node.js (a currently supported LTS version is recommended), then run:

```bash
npm test
```

Tests cover empty history and calculation of quantity, discount and refunds. Browser and live-market validation remain separate from these unit tests.

## Troubleshooting

- **Unsupported website:** open one of the recognized Shopee domains.
- **HTTP error or verification required:** complete the normal sign-in or verification process on Shopee; try again later if rate-limited.
- **Unexpected order response:** the unofficial order API may have changed.
- **Amounts look wrong:** report the market, currency and a synthetic or anonymized example. Never share order IDs or private account data.

Savings and refund allocations are estimates, not accounting records.

## Contributing

Use GitHub Issues for reproducible problems and pull requests for focused improvements. Do not include private order records in fixtures.

## License and disclaimer

[MIT](LICENSE). Maintained independently by [lowji194](https://github.com/lowji194). Shopee is a trademark of its respective owner. This project is unofficial and not affiliated with or endorsed by Shopee.

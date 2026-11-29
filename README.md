# Shopee Statistics

A lightweight, open-source Chromium Manifest V3 extension for understanding your own Shopee purchase history. The community edition replaces the legacy console script and bookmarklet.

## Features

- Scan completed orders from an active, signed-in Shopee tab.
- View spending, completed orders, purchased quantity and estimated savings.
- Review monthly spending and live scan progress.
- English interface, light/dark appearance and local-only processing.

Paid and advanced features, including licensing, review audits, product intelligence, price monitoring and external integrations, are not included.

## Installation

1. Clone this repository or download the source ZIP and extract it.
2. Open chrome://extensions in a Chromium browser.
3. Enable Developer mode, select **Load unpacked**, and choose the repository root.
4. Sign in to your own Shopee account, open the extension, and select **Scan orders**. Keep the popup open until completion.

No build step or dependencies are required.

## Market compatibility

The original implementation targets Vietnam. This edition recognizes the Vietnam, Indonesia, Thailand, Philippines, Malaysia, Singapore, Taiwan and Brazil storefronts and formats results in their respective currencies. Other storefronts are experimental: API paths, price scaling and schemas may differ. Live account testing is required before claiming full compatibility.

## Privacy and limitations

The extension requests active-tab and scripting permissions only. It reads order responses in the active Shopee tab on demand, does not extract credentials, transmit data to third parties or persist order history. Reports are discarded when the popup closes. Complete any sign-in or verification on Shopee itself. The unofficial order API may change without notice; savings and refund allocations are estimates, not accounting records.

## Development

Run `npm test` to execute the statistics tests. Source is organized into the popup, completed-order scanner and statistics module. Contributions and reproducible bug reports are welcome; never include private order data or tokens.

## License and attribution

MIT. Independently maintained by [Nguyen The Loi](https://theloi.io.vn). Shopee is a trademark of its respective owner. This project is not affiliated with or endorsed by Shopee.

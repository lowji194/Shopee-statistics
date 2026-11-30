import { isAllowedAffiliateUrl } from '../shared/affiliate-config';
import { normalizeAffiliateOffer } from '../shared/affiliate-matcher';
import { PORTS, SHOPEE_PRICE_UNIT } from '../shared/constants';
import { cleanProductKeyword } from '../shared/deal-analyzer';
import {
  exportReviewsCSV,
  exportVariantStatsCSV,
} from '../shared/export';
import {
  formatDate,
  formatRawVnd,
  parseProductUrl,
  shopeeImageUrl,
  shopeeProductUrl,
  shopeeShopUrl,
} from '../shared/format';
import { t, type TranslationKey } from '../shared/i18n';
import { requestChatGptReviewAnalysis, sendMessage } from '../shared/messaging';
import { analyzeProductTimeline } from '../shared/review-analyzer';
import {
  detectDefaultLocale,
  getSettings,
  setSetting,
  watchSetting,
} from '../shared/storage';
import type {
  BetterPriceOffer,
  BetterPricesResult,
  CompareSearchMode,
  DomProductSnapshot,
  Locale,
  PriceHistoryPoint,
  ProductInsightsResult,
  ReviewPurchaseAudit,
  ReviewScanResult,
  RuntimeEvent,
  ThemeMode,
} from '../shared/types';

const PDP_HOST_ID = 'shopee-statics-pdp-host';
const INLINE_SECTION_HOST_ID = 'shopee-statics-inline-pdp-host';
const INLINE_CTA_WRAP_ID = 'shopee-statics-inline-cta';
const INLINE_STYLE_ID = 'shopee-statics-inline-cta-css';
const PDP_MAX_REVIEW_PAGES = 50; // Up to 2,500 reviews (matching Script 2)

type InlineTabId = 'overview' | 'compare' | 'reviews';
type HistoryRange = '7d' | '1m' | '3m' | 'all';

const INLINE_CTA_CSS = `
#${INLINE_CTA_WRAP_ID} {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: 8px;
  vertical-align: middle;
}
#${INLINE_CTA_WRAP_ID} .ss-inline-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 44px;
  padding: 0 14px;
  border-radius: 3px;
  border: 1px solid transparent;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 13px;
  font-weight: 600;
  color: #ffffff;
  cursor: pointer;
  white-space: nowrap;
  transition: filter 0.15s ease, transform 0.1s ease;
}
#${INLINE_CTA_WRAP_ID} .ss-inline-btn:hover:not(:disabled) {
  filter: brightness(0.93);
}
#${INLINE_CTA_WRAP_ID} .ss-inline-btn:disabled {
  cursor: progress;
  opacity: 0.88;
}
#${INLINE_CTA_WRAP_ID} .ss-inline-btn.ss-btn-reviews {
  background: #0f766e;
}
#${INLINE_CTA_WRAP_ID} .ss-spin {
  animation: ssSpin 0.9s linear infinite;
}
@keyframes ssSpin {
  to { transform: rotate(360deg); }
}
`;

const THEME_VARS_CSS = `
:host {
  all: initial;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 13px;
}
.theme-root {
  --primary: #ee4d2d;
  --primary-hover: #d6381a;
  --success: #15803d;
  --success-bg: #f0fdf4;
  --warning: #b45309;
  --warning-bg: #fffbeb;
  --danger: #b91c1c;
  --danger-bg: #fef2f2;
  --info: #1d4ed8;
  --info-bg: #eff6ff;
  --bg: #ffffff;
  --bg-soft: #f8fafc;
  --border: #e2e8f0;
  --text: #0f172a;
  --muted: #64748b;
  color: var(--text);
}
.theme-root[data-theme="dark"] {
  --primary: #ff6347;
  --primary-hover: #e85237;
  --bg-soft: #1e293b;
  --border: #334155;
  --text: #f1f5f9;
  --muted: #94a3b8;
  --success: #22c55e;
  --success-bg: rgba(34, 197, 94, 0.16);
  --warning: #f59e0b;
  --warning-bg: rgba(245, 158, 11, 0.16);
  --danger: #f87171;
  --danger-bg: rgba(248, 113, 113, 0.16);
  --info: #60a5fa;
  --info-bg: rgba(96, 165, 250, 0.16);
}
`;

const SHARED_CARDS_CSS = `
.spin {
  animation: spin 0.9s linear infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}
.meta-note {
  font-size: 12px;
  color: var(--muted);
  margin-bottom: 10px;
}
.auto-banner {
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--success-bg);
  color: var(--success);
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 10px;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
th {
  text-align: left;
  padding: 7px 10px;
  background: var(--bg-soft);
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
  border-bottom: 1px solid var(--border);
}
th:last-child, td:last-child {
  text-align: right;
  white-space: nowrap;
}
td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--border);
}
tr.clickable-row {
  cursor: pointer;
}
tr.clickable-row:hover {
  background: var(--bg-soft);
}
.bar-track {
  width: 100%;
  height: 5px;
  border-radius: 999px;
  background: var(--border);
  margin-top: 4px;
  overflow: hidden;
}
.bar-fill {
  height: 100%;
  background: #0f766e;
  border-radius: 999px;
}
.top-badge {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  background: var(--success-bg);
  color: var(--success);
}
.insight-card {
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px;
  background: var(--bg-soft);
  margin-bottom: 12px;
}
.insight-prod-row {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-bottom: 10px;
}
.insight-thumb {
  width: 52px;
  height: 52px;
  object-fit: cover;
  border-radius: 8px;
  border: 1px solid var(--border);
  flex-shrink: 0;
}
.insight-title-link {
  color: var(--text);
  font-weight: 700;
  font-size: 13px;
  text-decoration: none;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.insight-title-link:hover {
  color: var(--primary);
  text-decoration: underline;
}
.price-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-top: 4px;
}
.price-main {
  font-size: 16px;
  font-weight: 700;
  color: var(--primary);
}
.price-orig {
  font-size: 12px;
  color: var(--muted);
  text-decoration: line-through;
}
.tone-box {
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 8px;
  border: 1px solid var(--border);
}
.tone-success {
  background: var(--success-bg);
  color: var(--success);
  border-color: var(--success);
}
.tone-warning {
  background: var(--warning-bg);
  color: var(--warning);
  border-color: var(--warning);
}
.tone-danger {
  background: var(--danger-bg);
  color: var(--danger);
  border-color: var(--danger);
}
.tone-info {
  background: var(--info-bg);
  color: var(--info);
  border-color: var(--info);
}
.tone-neutral {
  background: var(--bg);
  color: var(--text);
}
.stat-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 8px;
}
.stat-tile {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 7px 9px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.stat-head-row {
  display: flex;
  align-items: center;
  gap: 5px;
}
.stat-ic {
  width: 19px;
  height: 19px;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.ic-green { color: #16a34a; background: rgba(22, 163, 74, 0.14); }
.ic-blue { color: #2563eb; background: rgba(37, 99, 235, 0.14); }
.ic-red { color: #dc2626; background: rgba(220, 38, 38, 0.14); }
.ic-indigo { color: #4f46e5; background: rgba(79, 70, 229, 0.14); }
.ic-amber { color: #d97706; background: rgba(217, 119, 6, 0.15); }
.ic-teal { color: #0d9488; background: rgba(13, 148, 136, 0.14); }
.ic-violet { color: #7c3aed; background: rgba(124, 58, 237, 0.14); }
.theme-root[data-theme="dark"] .ic-green { color: #4ade80; background: rgba(74, 222, 128, 0.18); }
.theme-root[data-theme="dark"] .ic-blue { color: #60a5fa; background: rgba(96, 165, 250, 0.18); }
.theme-root[data-theme="dark"] .ic-red { color: #f87171; background: rgba(248, 113, 113, 0.18); }
.theme-root[data-theme="dark"] .ic-indigo { color: #818cf8; background: rgba(129, 140, 248, 0.18); }
.theme-root[data-theme="dark"] .ic-amber { color: #fbbf24; background: rgba(251, 191, 36, 0.18); }
.theme-root[data-theme="dark"] .ic-teal { color: #2dd4bf; background: rgba(45, 212, 191, 0.18); }
.theme-root[data-theme="dark"] .ic-violet { color: #a78bfa; background: rgba(167, 139, 250, 0.18); }
.stat-lbl {
  font-size: 11px;
  color: var(--muted);
}
.stat-val {
  font-size: 13px;
  font-weight: 700;
}
.spark-wrap {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px 10px;
  margin-top: 10px;
}
.spark-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  margin-bottom: 6px;
}
.range-pills {
  display: inline-flex;
  gap: 4px;
}
.range-pill {
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--bg-soft);
  color: var(--muted);
  font-size: 10px;
  font-weight: 600;
  cursor: pointer;
}
.range-pill.active {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
}
.target-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  padding: 8px 10px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  flex-wrap: wrap;
}
.target-input {
  flex: 1;
  min-width: 140px;
  padding: 6px 9px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg-soft);
  color: var(--text);
  font-size: 12px;
}
.trust-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  flex-wrap: wrap;
}
.pill-chip {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  border: 1px solid var(--border);
}
.compare-actions {
  display: flex;
  gap: 8px;
  margin-top: 8px;
  flex-wrap: wrap;
}
.compare-btn {
  padding: 7px 11px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.compare-btn.primary {
  flex: 1;
  background: #2563eb;
  border-color: #2563eb;
  color: #fff;
}
.compare-btn.teal {
  background: #0f766e;
  border-color: #0f766e;
  color: #fff;
}
.compare-btn.ai {
  flex: 1;
  background: linear-gradient(135deg, #6366f1, #0ea5e9);
  border-color: transparent;
  color: #fff;
}
.compare-btn:disabled {
  opacity: 0.65;
  cursor: progress;
}
.compare-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}
.compare-item {
  display: flex;
  gap: 10px;
  align-items: center;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}
.compare-item.is-affiliate {
  position: relative;
  overflow: hidden;
  border: 1.5px solid rgba(238, 77, 45, 0.55);
  background: linear-gradient(135deg, rgba(238, 77, 45, 0.08), rgba(245, 158, 11, 0.08));
  box-shadow: 0 4px 14px rgba(238, 77, 45, 0.12);
  animation: ss-aff-glow 2.6s ease-in-out infinite;
}
.compare-item.is-affiliate:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 18px rgba(238, 77, 45, 0.2);
}
.compare-item.is-affiliate::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, transparent 30%, rgba(255, 255, 255, 0.28) 50%, transparent 70%);
  transform: translateX(-100%);
  animation: ss-aff-sweep 3.2s ease-in-out infinite;
  pointer-events: none;
}
@keyframes ss-aff-glow {
  0%, 100% { box-shadow: 0 4px 14px rgba(238, 77, 45, 0.12); }
  50% { box-shadow: 0 4px 18px rgba(245, 158, 11, 0.24); }
}
@keyframes ss-aff-sweep {
  0%, 55% { transform: translateX(-100%); }
  100% { transform: translateX(100%); }
}
.compare-thumb {
  width: 44px;
  height: 44px;
  object-fit: cover;
  border-radius: 6px;
  flex-shrink: 0;
}
.compare-meta {
  flex: 1;
  min-width: 0;
  font-size: 12px;
}
.compare-sub {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  flex-wrap: wrap;
  font-size: 11px;
}
.compare-modes {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 3px;
  border-radius: 9px;
  background: var(--bg);
  border: 1px solid var(--border);
  margin-top: 8px;
}
.compare-mode-btn {
  border: none;
  background: transparent;
  color: var(--muted);
  border-radius: 7px;
  padding: 5px 10px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.compare-mode-btn.active {
  background: var(--primary);
  color: #ffffff;
}
.aff-group-title {
  font-size: 11px;
  font-weight: 700;
  color: var(--muted);
  margin: 10px 0 4px;
}
.aff-offer-btn {
  border: none;
  border-radius: 7px;
  padding: 5px 10px;
  font-size: 11px;
  font-weight: 700;
  background: var(--primary);
  color: #ffffff;
  cursor: pointer;
  flex-shrink: 0;
  transition: opacity 0.15s;
}
.aff-offer-btn:disabled {
  opacity: 0.6;
  cursor: wait;
}
.aff-consent-box {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg);
  font-size: 11.5px;
}
.compare-skeleton {
  height: 58px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: linear-gradient(90deg, var(--bg) 25%, var(--border) 50%, var(--bg) 75%);
  background-size: 200% 100%;
  animation: ss-shimmer 1.2s infinite;
}
@keyframes ss-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
.aff-top-strip {
  background: var(--bg-soft);
  border: 1.5px solid rgba(238, 77, 45, 0.35);
  border-radius: 12px;
  padding: 10px 12px;
  margin-bottom: 10px;
  box-shadow: 0 4px 16px rgba(238, 77, 45, 0.08);
}
.aff-top-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.aff-top-title {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text);
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.aff-top-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(185px, 1fr));
  gap: 8px;
}
.aff-top-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border-radius: 9px;
  background: var(--bg);
  border: 1px solid var(--border);
  transition: transform 0.16s ease, box-shadow 0.16s ease;
}
.aff-top-card.is-affiliate {
  position: relative;
  overflow: hidden;
  border: 1.5px solid rgba(238, 77, 45, 0.55);
  background: linear-gradient(135deg, rgba(238, 77, 45, 0.08), rgba(245, 158, 11, 0.08));
  animation: ss-aff-glow 2.6s ease-in-out infinite;
}
.aff-top-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(15, 23, 42, 0.1);
}
.aff-top-card-top {
  display: flex;
  gap: 8px;
  align-items: flex-start;
}
.aff-top-card-img {
  width: 48px;
  height: 48px;
  border-radius: 6px;
  object-fit: cover;
  flex-shrink: 0;
  background: var(--bg-soft);
}
.aff-top-card-name {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text);
  text-decoration: none;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.35;
}
.aff-top-card-name:hover {
  color: var(--primary);
}
.aff-top-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: auto;
  flex-wrap: wrap;
}
`;

const PDP_CSS = `
${THEME_VARS_CSS}
${SHARED_CARDS_CSS}
.dock {
  position: fixed;
  top: 50%;
  left: 16px;
  transform: translateY(-50%);
  z-index: 2147483645;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}
.action-pill {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  width: fit-content;
  gap: 0;
  padding: 10px;
  border-radius: 999px;
  border: none;
  color: #fff;
  background: #ee4d2d;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
  cursor: pointer;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  transition: gap 0.2s, padding 0.2s, background 0.15s, box-shadow 0.15s;
}
.action-pill svg {
  flex-shrink: 0;
}
.action-pill:hover:not(:disabled) {
  background: #d6381a;
  gap: 8px;
  padding: 10px 15px 10px 12px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);
}
.action-pill:disabled {
  cursor: progress;
  opacity: 0.9;
}
.action-pill.is-expanded {
  gap: 8px;
  padding: 10px 15px 10px 12px;
}
.action-pill.state-success,
.action-pill.state-added {
  background: #16a34a;
}
.action-pill.state-added:disabled {
  cursor: default;
  opacity: 1;
}
.action-pill.state-error {
  background: #dc2626;
}
.action-pill.btn-review {
  background: #0f766e;
}
.action-pill.btn-review:hover:not(:disabled) {
  background: #115e59;
}
.action-pill.btn-insights {
  background: #2563eb;
}
.action-pill.btn-insights:hover:not(:disabled) {
  background: #1d4ed8;
}
.pill-label {
  white-space: nowrap;
  max-width: 0;
  opacity: 0;
  overflow: hidden;
  transition: max-width 0.2s ease, opacity 0.15s ease;
}
.action-pill:hover .pill-label,
.action-pill.is-expanded .pill-label {
  max-width: 220px;
  opacity: 1;
}
@media (min-width: 1580px) {
  .action-pill {
    gap: 8px;
    padding: 10px 15px 10px 12px;
  }
  .pill-label {
    max-width: 220px;
    opacity: 1;
  }
}

/* Modal */
.overlay {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.modal {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 14px;
  width: 100%;
  max-width: 560px;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.35);
}
.modal.insights-modal {
  max-width: 640px;
}
.modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border);
}
.modal-title {
  font-size: 15px;
  font-weight: 700;
}
.close-btn {
  border: 1px solid var(--border);
  background: var(--bg-soft);
  color: var(--text);
  border-radius: 6px;
  width: 28px;
  height: 28px;
  cursor: pointer;
  font-size: 14px;
}
.modal-body {
  padding: 14px 16px;
  overflow-y: auto;
  flex: 1;
}
.modal-foot {
  display: flex;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--border);
  background: var(--bg-soft);
}
.foot-btn {
  flex: 1;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.foot-btn.primary {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
}
`;

const INLINE_SECTION_CSS = `
${THEME_VARS_CSS}
${SHARED_CARDS_CSS}
.inline-panel {
  max-width: 1200px;
  margin: 14px auto;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 10px;
  box-shadow: 0 2px 12px rgba(15, 23, 42, 0.06);
  overflow: hidden;
}
.inline-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  background: var(--bg-soft);
  border-bottom: 1px solid var(--border);
  gap: 10px;
  flex-wrap: wrap;
}
.inline-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
}
.inline-brand-dot {
  width: 9px;
  height: 9px;
  border-radius: 999px;
  background: var(--primary);
}
.inline-tabs {
  display: flex;
  gap: 6px;
  padding: 10px 16px 0;
  border-bottom: 1px solid var(--border);
  background: var(--bg);
  flex-wrap: wrap;
}
.inline-tab {
  padding: 8px 14px;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--muted);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s;
}
.inline-tab:hover {
  color: var(--text);
}
.inline-tab.active {
  color: var(--primary);
  border-bottom-color: var(--primary);
}
.inline-body {
  padding: 14px 16px;
}
.inline-overview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}
@media (max-width: 820px) {
  .inline-overview-grid {
    grid-template-columns: 1fr;
  }
}
.pro-lock-card {
  background: var(--bg-soft);
  border: 1px solid rgba(238, 77, 45, 0.35);
  border-radius: 10px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pro-inline-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.pro-sku-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pro-sku-thumb {
  width: 28px;
  height: 28px;
  border-radius: 5px;
  object-fit: cover;
  border: 1px solid var(--border);
  flex-shrink: 0;
}
.pro-tag {
  display: inline-block;
  margin-left: 5px;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
}
.pro-tag.lowest { background: var(--success-bg); color: var(--success); }
.pro-tag.preorder { background: var(--warning-bg); color: var(--warning); }
.pro-star-row {
  display: grid;
  grid-template-columns: 42px 1fr 78px;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  margin-top: 5px;
}
.pro-star-track {
  height: 7px;
  border-radius: 999px;
  background: var(--border);
  overflow: hidden;
}
.pro-star-fill {
  height: 100%;
  border-radius: 999px;
  background: #f59e0b;
}
.pro-voucher-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}
.pro-variants-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  margin-top: 8px;
}
.pro-variants-table th,
.pro-variants-table td {
  text-align: left;
  padding: 7px 8px;
  border-bottom: 1px solid var(--border);
}
.pro-variants-table th {
  font-size: 11px;
  color: var(--muted);
  font-weight: 700;
}
.pro-variants-table tr.clickable-row {
  cursor: pointer;
}
.pro-variants-table tr.clickable-row:hover {
  background: var(--bg-soft);
}
.audit-cta-card {
  background: linear-gradient(135deg, rgba(238, 77, 45, 0.09), rgba(245, 158, 11, 0.08));
  border: 1px solid rgba(238, 77, 45, 0.35);
  border-radius: 10px;
  padding: 12px;
  margin-bottom: 10px;
}
.audit-card-rich {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 14px;
  background: var(--bg);
  margin-bottom: 12px;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
}
.audit-hero {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  padding: 12px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--bg-soft);
}
.audit-hero.tone-success {
  background: linear-gradient(135deg, rgba(22, 163, 74, 0.1), rgba(16, 185, 129, 0.04));
  border-color: rgba(22, 163, 74, 0.35);
}
.audit-hero.tone-warning {
  background: linear-gradient(135deg, rgba(217, 119, 6, 0.11), rgba(245, 158, 11, 0.04));
  border-color: rgba(217, 119, 6, 0.35);
}
.audit-hero.tone-danger {
  background: linear-gradient(135deg, rgba(220, 38, 38, 0.11), rgba(244, 63, 94, 0.04));
  border-color: rgba(220, 38, 38, 0.35);
}
.audit-ring-outer {
  width: 62px;
  height: 62px;
  border-radius: 50%;
  padding: 5px;
  flex-shrink: 0;
  box-shadow: 0 3px 10px rgba(15, 23, 42, 0.08);
}
.audit-ring-inner {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: var(--bg);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  line-height: 1;
}
.audit-ring-num {
  font-size: 18px;
  font-weight: 800;
}
.audit-ring-denom {
  font-size: 9px;
  font-weight: 600;
  color: var(--muted);
  margin-top: 1px;
}
.audit-badge-solid {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  color: #ffffff;
}
.audit-badge-solid.tone-success { background: #16a34a; }
.audit-badge-solid.tone-warning { background: #d97706; }
.audit-badge-solid.tone-danger { background: #dc2626; }
.audit-cov-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 3px;
}
.audit-cov-track {
  flex: 1;
  max-width: 140px;
  height: 6px;
  border-radius: 999px;
  background: var(--border);
  overflow: hidden;
}
.audit-cov-fill {
  height: 100%;
  border-radius: 999px;
  background: #2563eb;
}
.val-tone-success { color: var(--success); }
.val-tone-warning { color: var(--warning); }
.val-tone-danger { color: var(--danger); }
.val-tone-info { color: var(--info); }
.audit-sig-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 10px;
}
.audit-sig-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  border: 1px solid var(--border);
  border-left-width: 4px;
}
.audit-sig-item.tone-success {
  background: var(--success-bg);
  color: var(--success);
  border-color: rgba(22, 163, 74, 0.25);
  border-left-color: var(--success);
}
.audit-sig-item.tone-warning {
  background: var(--warning-bg);
  color: var(--warning);
  border-color: rgba(217, 119, 6, 0.28);
  border-left-color: var(--warning);
}
.audit-sig-item.tone-danger {
  background: var(--danger-bg);
  color: var(--danger);
  border-color: rgba(220, 38, 38, 0.28);
  border-left-color: var(--danger);
}
.audit-sig-item.tone-info {
  background: var(--info-bg);
  color: var(--info);
  border-color: rgba(37, 99, 235, 0.25);
  border-left-color: var(--info);
}
.audit-topics-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 10px;
}
@media (max-width: 720px) {
  .audit-topics-grid { grid-template-columns: 1fr; }
}
.audit-topic-card {
  border-radius: 9px;
  padding: 10px 11px;
  border: 1px solid var(--border);
  border-top-width: 3px;
  background: var(--bg-soft);
}
.audit-topic-card.pros {
  border-top-color: #16a34a;
  background: rgba(22, 163, 74, 0.045);
}
.audit-topic-card.cons {
  border-top-color: #dc2626;
  background: rgba(220, 38, 38, 0.045);
}
.audit-topic-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  margin-bottom: 8px;
}
.audit-topic-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 6px;
}
.audit-topic-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  font-weight: 600;
}
.audit-topic-count {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
}
.audit-topic-count.pros { background: var(--success-bg); color: var(--success); }
.audit-topic-count.cons { background: var(--danger-bg); color: var(--danger); }
.audit-topic-bar {
  height: 5px;
  border-radius: 999px;
  background: var(--border);
  overflow: hidden;
}
.audit-topic-bar-fill.pros { height: 100%; background: #16a34a; border-radius: 999px; }
.audit-topic-bar-fill.cons { height: 100%; background: #dc2626; border-radius: 999px; }
.audit-quotes-sec {
  margin-top: 12px;
}
.audit-quotes-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 700;
  font-size: 12px;
  margin-bottom: 6px;
}
.audit-quote-box {
  background: var(--bg-soft);
  border: 1px solid var(--border);
  border-left: 3.5px solid #f59e0b;
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 12px;
  margin-top: 6px;
}
.audit-quote-box.danger {
  border-left-color: #dc2626;
  background: var(--danger-bg);
}
.audit-quote-head {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 5px;
}
.audit-star-pill {
  padding: 1px 6px;
  border-radius: 5px;
  font-size: 10.5px;
  font-weight: 800;
  background: rgba(245, 158, 11, 0.18);
  color: var(--warning);
}
.audit-variant-pill {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  background: var(--bg);
  border: 1px solid var(--border);
  color: var(--muted);
}
.audit-quote-lines {
  display: flex;
  flex-direction: column;
  gap: 3px;
  line-height: 1.45;
}
.audit-quote-kv {
  font-size: 11.5px;
}
.audit-quote-k {
  color: var(--muted);
  font-weight: 600;
  margin-right: 4px;
}
.timeline-box {
  margin-top: 10px;
  padding: 10px;
  border-radius: 9px;
  background: var(--bg);
  border: 1px solid var(--border);
}
.timeline-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.timeline-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text);
}
.timeline-bars {
  display: flex;
  align-items: flex-end;
  gap: 6px;
  height: 112px;
  padding: 14px 4px 2px;
  margin-top: 8px;
  border-bottom: 1px solid var(--border);
  overflow-x: auto;
}
.timeline-col {
  flex: 1 1 0;
  min-width: 28px;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
  cursor: default;
}
.timeline-val {
  font-size: 10px;
  font-weight: 700;
  color: var(--muted);
  line-height: 1;
}
.timeline-val.spike {
  color: var(--primary);
}
.timeline-bar {
  width: 100%;
  max-width: 26px;
  min-height: 4px;
  border-radius: 5px 5px 2px 2px;
  background: linear-gradient(180deg, #60a5fa, #2563eb);
  transition: transform 0.12s ease, filter 0.12s ease;
}
.timeline-col:hover .timeline-bar {
  filter: brightness(1.08);
  transform: translateY(-1px);
}
.timeline-bar.spike {
  background: linear-gradient(180deg, #fb923c, #ee4d2d);
  box-shadow: 0 2px 8px rgba(238, 77, 45, 0.28);
}
.timeline-lbl {
  font-size: 10px;
  font-weight: 600;
  color: var(--muted);
  white-space: nowrap;
}
.timeline-lbl.spike {
  color: var(--primary);
  font-weight: 700;
}
.timeline-spike-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.timeline-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 8px;
}
`;

function svgEl(paths: string[], cls = '', size = 17): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  if (cls) svg.setAttribute('class', cls);
  for (const d of paths) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

function filterSparkPoints(
  points: PriceHistoryPoint[],
  range: HistoryRange
): PriceHistoryPoint[] {
  if (range === 'all' || points.length <= 1) return points;
  const days = range === '7d' ? 7 : range === '1m' ? 30 : 90;
  const cutoff = Date.now() - days * 86_400_000;
  const filtered = points.filter((p) => p.ts >= cutoff);
  return filtered.length >= 2 ? filtered : points;
}

function renderSparklineSvg(
  points: PriceHistoryPoint[],
  locale: Locale
): SVGSVGElement | null {
  if (points.length < 2) return null;
  const ns = 'http://www.w3.org/2000/svg';
  const w = 520;
  const h = 92;
  const padX = 8;
  const padY = 12;

  const prices = points.map((p) => p.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = Math.max(1, max - min);

  const coords = points.map((pt, idx) => {
    const x =
      padX + (idx / Math.max(1, points.length - 1)) * (w - padX * 2);
    const y = h - padY - ((pt.price - min) / span) * (h - padY * 2);
    return { x, y, pt };
  });

  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', String(h));
  svg.style.display = 'block';

  const polylinePts = coords
    .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(' ');
  const areaPts = `${coords[0].x.toFixed(1)},${h - padY} ${polylinePts} ${coords[
    coords.length - 1
  ].x.toFixed(1)},${h - padY}`;

  const area = document.createElementNS(ns, 'polygon');
  area.setAttribute('points', areaPts);
  area.setAttribute('fill', 'rgba(238, 77, 45, 0.14)');
  svg.appendChild(area);

  const line = document.createElementNS(ns, 'polyline');
  line.setAttribute('points', polylinePts);
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', '#ee4d2d');
  line.setAttribute('stroke-width', '2');
  line.setAttribute('stroke-linecap', 'round');
  line.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(line);

  for (const c of coords) {
    if (
      c !== coords[0] &&
      c !== coords[coords.length - 1] &&
      coords.length > 16
    ) {
      continue;
    }
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', c.x.toFixed(1));
    dot.setAttribute('cy', c.y.toFixed(1));
    dot.setAttribute(
      'r',
      c === coords[0] || c === coords[coords.length - 1] ? '3.4' : '2.4'
    );
    dot.setAttribute('fill', '#ee4d2d');
    const titleEl = document.createElementNS(ns, 'title');
    titleEl.textContent = `${new Date(c.pt.ts).toLocaleDateString(
      locale === 'en' ? 'en-US' : 'vi-VN'
    )}: ${formatRawVnd(c.pt.price, locale)}`;
    dot.appendChild(titleEl);
    svg.appendChild(dot);
  }

  return svg;
}

function selectShopeeVariantOnPage(variantLabel: string): boolean {
  if (!variantLabel) return false;
  const targets = [
    variantLabel.trim().toLowerCase(),
    ...variantLabel
      .split(/\s*\/\s*|\s*,\s*|\s*\|\s*/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  ];

  const buttons = Array.from(
    document.querySelectorAll<HTMLElement>(
      'button.sApkZm, button[aria-label], button.product-variation, [role="radio"]'
    )
  );

  let matchedAny = false;
  for (const target of targets) {
    const match = buttons.find((btn) => {
      const aria = btn.getAttribute('aria-label')?.trim().toLowerCase() ?? '';
      const text = btn.textContent?.trim().toLowerCase() ?? '';
      return aria === target || text === target;
    });
    const isDisabled =
      match instanceof HTMLButtonElement
        ? match.disabled
        : match?.getAttribute('aria-disabled') === 'true';
    if (match && !isDisabled && match.getAttribute('aria-disabled') !== 'true') {
      match.click();
      matchedAny = true;
      if (target === targets[0]) break;
    }
  }
  return matchedAny;
}

function findMuaNgayButton(): HTMLButtonElement | null {
  const exact = document.querySelector<HTMLButtonElement>(
    '.bwPwYa button.btn-solid-primary'
  );
  if (exact) return exact;

  const root =
    document.querySelector('#sll2-normal-pdp-main') ??
    document.querySelector('[role="main"]') ??
    document.querySelector('main') ??
    document.body;
  if (!root) return null;

  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button'));
  return (
    buttons.find((btn) => {
      const txt = btn.textContent?.trim().toLowerCase() ?? '';
      if (!txt || btn.closest(`#${INLINE_CTA_WRAP_ID}`)) return false;
      return txt === 'mua ngay' || txt === 'buy now' || txt.startsWith('mua ngay');
    }) ??
    buttons.find((btn) => {
      const txt = btn.textContent?.trim().toLowerCase() ?? '';
      if (!txt || btn.closest(`#${INLINE_CTA_WRAP_ID}`)) return false;
      return txt.includes('thêm vào giỏ') || txt.includes('add to cart');
    }) ??
    null
  );
}

function findInlineSectionAnchor(muaNgayBtn: HTMLButtonElement | null): Element | null {
  const candidates: Array<Element | null> = [
    document.querySelector('.product-briefing'),
    document.querySelector('#sll2-normal-pdp-main section'),
  ];
  for (const c of candidates) {
    if (c && c.parentNode) return c;
  }

  let cursor: HTMLElement | null = muaNgayBtn?.parentElement ?? null;
  while (cursor && cursor !== document.body) {
    const rect = cursor.getBoundingClientRect();
    if (
      (cursor.tagName === 'SECTION' || rect.width >= 600) &&
      rect.height >= 260 &&
      rect.height <= 1900 &&
      cursor.parentNode
    ) {
      return cursor;
    }
    cursor = cursor.parentElement;
  }
  return null;
}

interface StatIconSpec {
  paths: string[];
  toneClass: string;
}

function makeStatTile(
  label: string,
  value: string,
  icon?: StatIconSpec,
  valToneClass = ''
): HTMLDivElement {
  const tile = document.createElement('div');
  tile.className = 'stat-tile';
  const head = document.createElement('div');
  head.className = 'stat-head-row';
  if (icon) {
    const badge = document.createElement('span');
    badge.className = `stat-ic ${icon.toneClass}`;
    badge.appendChild(svgEl(icon.paths, '', 12));
    head.appendChild(badge);
  }
  const lbl = document.createElement('span');
  lbl.className = 'stat-lbl';
  lbl.textContent = label;
  head.appendChild(lbl);
  const val = document.createElement('strong');
  val.className = `stat-val ${valToneClass}`.trim();
  val.textContent = value;
  tile.append(head, val);
  return tile;
}

function parseVndNumberFromText(text: string): number {
  const m = /₫\s*([\d.,]+)|([\d.,]+)\s*₫/.exec(text);
  const numStr = m?.[1] ?? m?.[2] ?? '';
  if (!numStr) return 0;
  const digits = numStr.replace(/[.,]/g, '');
  const vnd = Number(digits);
  return Number.isFinite(vnd) && vnd >= 1000 ? vnd * SHOPEE_PRICE_UNIT : 0;
}

function extractDomProductSnapshot(): DomProductSnapshot {
  const root =
    document.querySelector('#sll2-normal-pdp-main') ??
    document.querySelector('[role="main"]') ??
    document.querySelector('main') ??
    document.body;

  const h1Text = root?.querySelector('h1')?.textContent?.trim() ?? '';
  const docTitle = document.title.replace(/\s*\|\s*Shopee.*$/i, '').trim();
  const title = h1Text || docTitle || undefined;

  const ogImg =
    document.querySelector<HTMLMetaElement>('meta[property="og:image"]')?.content ||
    root?.querySelector<HTMLImageElement>('img')?.src ||
    '';

  let currentPrice = 0;
  let listedOriginalPrice: number | null = null;
  let bestFontSize = 0;

  if (root) {
    const priceCandidates = Array.from(root.querySelectorAll<HTMLElement>('div, span'));
    for (const el of priceCandidates) {
      if (el.closest(`#${PDP_HOST_ID}, #${INLINE_SECTION_HOST_ID}`)) continue;
      if (el.children.length > 0) continue;
      const txt = el.textContent?.trim() ?? '';
      if (!txt || txt.length > 36 || !txt.includes('₫')) continue;
      const raw = parseVndNumberFromText(txt);
      if (raw <= 0) continue;

      const cs = getComputedStyle(el);
      const isStruck =
        cs.textDecorationLine.includes('line-through') ||
        cs.textDecoration.includes('line-through');
      if (isStruck) {
        if (!listedOriginalPrice || raw > listedOriginalPrice) {
          listedOriginalPrice = raw;
        }
        continue;
      }
      const fs = parseFloat(cs.fontSize) || 14;
      if (fs > bestFontSize || currentPrice === 0) {
        bestFontSize = fs;
        currentPrice = raw;
      }
    }
  }

  return {
    title,
    image: ogImg || undefined,
    currentPrice: currentPrice > 0 ? currentPrice : undefined,
    listedOriginalPrice,
  };
}

async function mountPdpDock(): Promise<void> {
  if (window !== window.top) return;
  if (document.getElementById(PDP_HOST_ID)) return;

  const initial = await getSettings([
    'locale',
    'theme',
    'pdpAutoSelectTopVariant',
    'affiliateEnabled',
    'affiliateConsentAccepted',
    'affiliateAutoPdpEnabled',
    'affiliateCompareEnabled',
    'affiliateRelatedEnabled',
  ]);
  let locale: Locale = initial.locale ?? detectDefaultLocale();
  let theme: ThemeMode = initial.theme;
  let autoSelectTop = initial.pdpAutoSelectTopVariant;
  let affiliateEnabled = initial.affiliateEnabled;
  let affiliateConsentAccepted = initial.affiliateConsentAccepted;
  let affiliateAutoPdpEnabled = initial.affiliateAutoPdpEnabled;

  let isPdp = parseProductUrl(location.href) !== null;
  let currentProductKey = '';
  let insightsRetryKey = '';
  let watchState: 'idle' | 'loading' | 'success' | 'added' | 'error' = 'idle';
  let watchErrMsg = '';
  let currentTargetVnd: number | null = null;
  let targetSaving = false;

  let reviewScanning = false;
  let reviewScanMode: 'free_variants' | 'pro_audit' = 'free_variants';
  let stayOnOverviewScan = false;
  let reviewPct = 0;
  let reviewFetched = 0;
  let reviewTargetTotal = 0;
  let reviewScanResult: ReviewScanResult | null = null;
  let reviewModalOpen = false;
  let autoSelectedName = '';

  let insightsLoading = false;
  let insightsModalOpen = false;
  let insightsData: ProductInsightsResult | null = null;
  let insightsRange: HistoryRange = 'all';

  let compareLoading = false;
  let compareMode: CompareSearchMode = 'compare';
  let compareData: BetterPricesResult | null = null;
  let openingOfferKey: string | null = null;
  let offerErrorMsg = '';
  let pdpAutoOffers: BetterPriceOffer[] = [];
  let pdpAutoLoadedKey = '';
  let pdpAutoLoading = false;

  let inlineCollapsed = false;
  let inlineTab: InlineTabId = 'overview';

  // Floating Dock + Modal Shadow DOM
  const host = document.createElement('div');
  host.id = PDP_HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = PDP_CSS;
  shadow.appendChild(styleEl);

  const dock = document.createElement('div');
  dock.className = 'dock theme-root';
  dock.dataset.theme = theme;
  shadow.appendChild(dock);

  const modalContainer = document.createElement('div');
  modalContainer.className = 'theme-root';
  modalContainer.dataset.theme = theme;
  shadow.appendChild(modalContainer);

  (document.body ?? document.documentElement).appendChild(host);

  // Inline 3-Tab Analytics Section Shadow DOM (injected below PDP Product Briefing)
  const inlineHost = document.createElement('div');
  inlineHost.id = INLINE_SECTION_HOST_ID;
  const inlineShadow = inlineHost.attachShadow({ mode: 'open' });
  const inlineStyle = document.createElement('style');
  inlineStyle.textContent = INLINE_SECTION_CSS;
  const inlineRoot = document.createElement('div');
  inlineRoot.className = 'theme-root';
  inlineRoot.dataset.theme = theme;
  inlineShadow.append(inlineStyle, inlineRoot);

  function ensureInlineCtaCss(): void {
    if (document.getElementById(INLINE_STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = INLINE_STYLE_ID;
    s.textContent = INLINE_CTA_CSS;
    (document.head ?? document.documentElement).appendChild(s);
  }

  function updateAllViews(): void {
    renderDock();
    renderInlineCtaButtons();
    renderInlineSection();
    renderModal();
  }

  async function saveTargetWatch(targetVnd: number | null): Promise<void> {
    if (targetSaving || !isPdp) return;
    const parsed = parseProductUrl(location.href);
    if (!parsed) return;
    targetSaving = true;
    updateAllViews();
    const rawTarget =
      targetVnd && targetVnd > 0
        ? Math.round(targetVnd * SHOPEE_PRICE_UNIT)
        : null;
    try {
      const existing = await sendMessage('getPriceWatch', parsed);
      if (existing) {
        const res = await sendMessage('setPriceWatchTarget', {
          shopId: parsed.shopId,
          itemId: parsed.itemId,
          targetPrice: rawTarget,
        });
        if (res.ok) {
          watchState = 'added';
          currentTargetVnd = targetVnd && targetVnd > 0 ? targetVnd : null;
        }
      } else {
        const res = await sendMessage('addPriceWatch', {
          url: location.href,
          targetPrice: rawTarget,
        });
        if (res.ok) {
          watchState = 'added';
          currentTargetVnd = targetVnd && targetVnd > 0 ? targetVnd : null;
        }
      }
    } catch {
      // keep previous state
    } finally {
      targetSaving = false;
      updateAllViews();
    }
  }

  async function loadInsightsIfNeeded(
    openModalAfter = false,
    forceRefresh = false,
    passiveOnly = true
  ): Promise<void> {
    const parsed = parseProductUrl(location.href);
    if (!parsed) return;
    const reqKey = `${parsed.shopId}_${parsed.itemId}`;
    if (
      !forceRefresh &&
      insightsData &&
      insightsData.ok &&
      !insightsData.partialFromDom &&
      currentProductKey === reqKey
    ) {
      if (openModalAfter) {
        reviewModalOpen = false;
        insightsModalOpen = true;
        renderModal();
      }
      return;
    }
    if (insightsLoading) return;
    insightsLoading = true;
    updateAllViews();
    try {
      const domSnapshot = extractDomProductSnapshot();
      const res = await sendMessage('getProductInsights', {
        url: location.href,
        domSnapshot,
        passiveOnly,
      });
      if (reqKey !== currentProductKey) return;
      insightsData = res;
      if (res.ok) {
        void loadPdpAutoRecommendations(res, reqKey);
      }
      if (openModalAfter) {
        reviewModalOpen = false;
        insightsModalOpen = true;
      }
    } catch (err) {
      if (reqKey !== currentProductKey) return;
      insightsData = {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        itemId: 0,
        shopId: 0,
        title: '',
        image: '',
        currentPrice: 0,
        listedOriginalPrice: null,
        historicalSold: 0,
        monthlySold: 0,
        stock: 0,
        ratingStar: 0,
        ratingCount: 0,
        history: [],
        deal: {
          currentPrice: 0,
          listedOriginalPrice: null,
          claimedDiscountPct: 0,
          minPrice: 0,
          maxPrice: 0,
          avgPrice: 0,
          pctVsAvg: 0,
          pctVsBaseline: 0,
          pointCount: 0,
          verdictTone: 'neutral',
          verdictKey: 'dealFair',
          signals: [],
        },
        shopTrust: null,
      };
      if (openModalAfter) {
        reviewModalOpen = false;
        insightsModalOpen = true;
      }
    } finally {
      insightsLoading = false;
      updateAllViews();
    }
  }

  async function refreshWatchStatus(): Promise<void> {
    const href = location.href;
    const parsed = parseProductUrl(href);
    isPdp = parsed !== null;
    const nextKey = parsed ? `${parsed.shopId}_${parsed.itemId}` : '';
    const changedProduct = nextKey !== currentProductKey;

    if (changedProduct) {
      currentProductKey = nextKey;
      insightsData = null;
      compareData = null;
      compareMode = 'compare';
      compareLoading = false;
      openingOfferKey = null;
      offerErrorMsg = '';
      pdpAutoOffers = [];
      pdpAutoLoadedKey = '';
      pdpAutoLoading = false;
      insightsModalOpen = false;
      reviewModalOpen = false;
      reviewScanResult = null;
      reviewScanning = false;
      stayOnOverviewScan = false;
      reviewTargetTotal = 0;
      autoSelectedName = '';
      currentTargetVnd = null;
      inlineTab = 'overview';
    }

    if (!parsed) {
      if (inlineHost.isConnected) inlineHost.remove();
      document.getElementById(INLINE_CTA_WRAP_ID)?.remove();
      updateAllViews();
      return;
    }

    try {
      const existing = await sendMessage('getPriceWatch', parsed);
      if (location.href !== href) return;
      watchState = existing ? 'added' : 'idle';
      currentTargetVnd =
        existing?.targetPrice && existing.targetPrice > 0
          ? Math.round(existing.targetPrice / SHOPEE_PRICE_UNIT)
          : null;
      watchErrMsg = '';
    } catch {
      watchState = 'idle';
    }

    updateAllViews();
    if (changedProduct) {
      void loadInsightsIfNeeded(false, false, true);
    }
  }

  async function handleTrackPrice(): Promise<void> {
    if (watchState === 'loading' || watchState === 'added') return;
    watchState = 'loading';
    watchErrMsg = '';
    updateAllViews();
    try {
      const res = await sendMessage('addPriceWatch', { url: location.href });
      if (res.ok) {
        watchState = 'success';
        updateAllViews();
        window.setTimeout(() => {
          if (watchState === 'success') {
            watchState = 'added';
            updateAllViews();
          }
        }, 1500);
      } else {
        watchState = 'error';
        watchErrMsg = res.error ?? 'Failed';
        updateAllViews();
      }
    } catch (err) {
      watchState = 'error';
      watchErrMsg = err instanceof Error ? err.message : String(err);
      updateAllViews();
    }
  }

  async function handleReviewStats(
    openPopup = true,
    proAuditMode = false,
    stayOnCurrentTab = false
  ): Promise<void> {
    if (reviewScanning) return;
    const parsed = parseProductUrl(location.href);
    if (!parsed) return;
    ensureEventPort();
    reviewScanning = true;
    reviewScanMode = proAuditMode ? 'pro_audit' : 'free_variants';
    stayOnOverviewScan = stayOnCurrentTab;
    reviewPct = 0;
    reviewFetched = 0;
    reviewTargetTotal = 0;
    autoSelectedName = '';
    reviewScanResult = null;
    reviewModalOpen = false;
    insightsModalOpen = false;
    updateAllViews();

    try {
      const res = await sendMessage('startReviewScan', {
        url: location.href,
        starFilter: 0,
        needsMedia: false,
        needsComment: false,
        maxPages: proAuditMode ? undefined : PDP_MAX_REVIEW_PAGES,
        ...(proAuditMode ? { starFilters: [1, 2, 3, 4, 5], proAnalyze: true } : {}),
      });
      if (!res.started) {
        reviewScanning = false;
        stayOnOverviewScan = false;
        reviewScanResult = {
          phase: 'error',
          reviews: [],
          variantStats: [],
          total: 0,
          shopId: parsed.shopId,
          itemId: parsed.itemId,
          errorCode: 'UNKNOWN',
          errorMessage: res.reason ?? 'Could not start review scan',
        };
        if (openPopup && !proAuditMode && !stayOnCurrentTab) reviewModalOpen = true;
        updateAllViews();
      } else if (!openPopup && !stayOnCurrentTab) {
        inlineTab = 'reviews';
        updateAllViews();
      }
    } catch (err) {
      reviewScanning = false;
      stayOnOverviewScan = false;
      reviewScanResult = {
        phase: 'error',
        reviews: [],
        variantStats: [],
        total: 0,
        shopId: parsed.shopId,
        itemId: parsed.itemId,
        errorCode: 'UNKNOWN',
        errorMessage: err instanceof Error ? err.message : String(err),
      };
      if (openPopup && !stayOnCurrentTab) reviewModalOpen = true;
      updateAllViews();
    }
  }

  async function loadPdpAutoRecommendations(
    res: ProductInsightsResult,
    reqKey: string
  ): Promise<void> {
    if (
      !affiliateEnabled ||
      !affiliateAutoPdpEnabled ||
      !affiliateConsentAccepted ||
      !res.ok ||
      !res.title ||
      pdpAutoLoading ||
      pdpAutoLoadedKey === reqKey
    ) {
      return;
    }
    pdpAutoLoading = true;
    pdpAutoLoadedKey = reqKey;
    updateAllViews();
    try {
      const affRes = await sendMessage('getAffiliateRecommendations', {
        feature: 'pdp_auto',
        pageType: 'product',
        shopId: res.shopId > 0 ? String(res.shopId) : undefined,
        itemId: res.itemId > 0 ? String(res.itemId) : undefined,
        title: res.title,
        currentPrice:
          res.currentPrice > 0
            ? Math.round(res.currentPrice / SHOPEE_PRICE_UNIT)
            : undefined,
        categoryId: res.categoryId,
        brand: res.brand,
        model: res.model,
        limit: 5,
      }).catch(() => null);
      if (reqKey !== currentProductKey) return;

      const compareBasePrice =
        res.priceMax && res.priceMax > res.currentPrice
          ? res.priceMax
          : res.currentPrice;
      const deduped = new Map<string, BetterPriceOffer>();
      if (affRes?.success && affRes.products.length > 0) {
        for (const p of affRes.products) {
          if (!p.affiliateAvailable) continue;
          const item = normalizeAffiliateOffer({
            product: p,
            sourceCode: affRes.sourceCode,
            baseTitle: res.title,
            basePrice: compareBasePrice,
            baseBrand: res.brand,
            baseModel: res.model,
          });
          if (!item || item.itemId === res.itemId) continue;
          const k = `${item.shopId}:${item.itemId}`;
          if (!deduped.has(k)) deduped.set(k, item);
        }
      }

      const merged = Array.from(deduped.values()).sort((a, b) => {
        const groupA = a.matchGroup === 'same_model' ? 0 : 1;
        const groupB = b.matchGroup === 'same_model' ? 0 : 1;
        if (groupA !== groupB) return groupA - groupB;
        return b.similarity - a.similarity;
      });
      pdpAutoOffers = merged.slice(0, 5);
    } catch {
      if (reqKey === currentProductKey) pdpAutoOffers = [];
    } finally {
      pdpAutoLoading = false;
      if (reqKey === currentProductKey) updateAllViews();
    }
  }

  async function handleOpenAffiliateOffer(offer: BetterPriceOffer): Promise<void> {
    if (!offer.offerId || !offer.sourceCode || openingOfferKey) return;
    const key = `${offer.shopId}:${offer.itemId}`;
    openingOfferKey = key;
    offerErrorMsg = '';
    updateAllViews();
    try {
      const res = await sendMessage('openAffiliateOffer', {
        offerId: offer.offerId,
        sourceCode: offer.sourceCode,
      });
      if (res.success && res.url && isAllowedAffiliateUrl(res.url)) {
        window.open(res.url, '_blank', 'noopener,noreferrer');
      } else {
        offerErrorMsg = t(locale, 'affOfferUnavailable');
      }
    } catch {
      offerErrorMsg = t(locale, 'affOfferUnavailable');
    } finally {
      openingOfferKey = null;
      updateAllViews();
    }
  }

  async function handleAcceptAffiliateConsent(): Promise<void> {
    await setSetting('affiliateConsentAccepted', true);
    affiliateConsentAccepted = true;
    if (insightsData?.ok) {
      void loadPdpAutoRecommendations(insightsData, currentProductKey);
      if (compareData || inlineTab === 'compare' || insightsModalOpen) {
        void handleFindBetterPrices(compareMode);
      }
    }
    updateAllViews();
  }

  async function handleFindBetterPrices(
    modeOverride?: CompareSearchMode
  ): Promise<void> {
    if (compareLoading || !insightsData || !insightsData.ok) return;
    if (modeOverride) compareMode = modeOverride;
    const reqKey = currentProductKey;
    compareLoading = true;
    offerErrorMsg = '';
    updateAllViews();
    try {
      const res = await sendMessage('findBetterPrices', {
        title: insightsData.title,
        itemId: insightsData.itemId,
        shopId: insightsData.shopId,
        currentPrice: insightsData.currentPrice,
        priceMax: insightsData.priceMax,
        categoryId: insightsData.categoryId,
        brand: insightsData.brand,
        model: insightsData.model,
        mode: compareMode,
      });
      if (reqKey !== currentProductKey) return;
      compareData = res;
    } catch {
      if (reqKey !== currentProductKey) return;
      compareData = {
        ok: false,
        offers: [],
        searchKeyword: cleanProductKeyword(insightsData.title),
        fallbackSearchUrl: `https://shopee.vn/search?keyword=${encodeURIComponent(
          cleanProductKeyword(insightsData.title)
        )}&order=asc&sortBy=price`,
        mode: compareMode,
      };
    } finally {
      compareLoading = false;
      updateAllViews();
    }
  }

  function closeAllModals(): void {
    reviewModalOpen = false;
    insightsModalOpen = false;
    renderModal();
  }

  // ---------- Shared Card Builders (no duplication between Inline & Modal) ----------

  function buildDealCard(res: ProductInsightsResult): HTMLDivElement {
    const prodCard = document.createElement('div');
    prodCard.className = 'insight-card';

    const prodRow = document.createElement('div');
    prodRow.className = 'insight-prod-row';
    if (res.image) {
      const img = document.createElement('img');
      img.className = 'insight-thumb';
      img.src = shopeeImageUrl(res.image);
      img.alt = res.title;
      prodRow.appendChild(img);
    }
    const meta = document.createElement('div');
    meta.style.cssText = 'flex:1;min-width:0;';
    const titleLink = document.createElement('a');
    titleLink.className = 'insight-title-link';
    titleLink.href = shopeeProductUrl(res.shopId, res.itemId);
    titleLink.target = '_blank';
    titleLink.rel = 'noopener noreferrer';
    titleLink.textContent = res.title;

    const priceRow = document.createElement('div');
    priceRow.className = 'price-row';
    const curPrice = document.createElement('span');
    curPrice.className = 'price-main';
    curPrice.textContent = formatRawVnd(res.currentPrice, locale);
    priceRow.appendChild(curPrice);
    if (res.listedOriginalPrice && res.listedOriginalPrice > res.currentPrice) {
      const orig = document.createElement('span');
      orig.className = 'price-orig';
      orig.textContent = formatRawVnd(res.listedOriginalPrice, locale);
      priceRow.appendChild(orig);
    }
    meta.append(titleLink, priceRow);
    prodRow.appendChild(meta);
    prodCard.appendChild(prodRow);

    const verdictBox = document.createElement('div');
    verdictBox.className = `tone-box tone-${res.deal.verdictTone}`;
    const verdictPrefix =
      res.deal.verdictTone === 'warning' || res.deal.verdictTone === 'danger'
        ? '⚠ '
        : res.deal.verdictTone === 'success'
        ? '✓ '
        : 'ℹ ';
    verdictBox.textContent = `${verdictPrefix}${t(
      locale,
      res.deal.verdictKey,
      Math.abs(Math.round(res.deal.pctVsAvg))
    )}`;
    prodCard.appendChild(verdictBox);

    if (res.deal.signals.includes('possibleFakeDiscount')) {
      const fakeBox = document.createElement('div');
      fakeBox.className = 'tone-box tone-warning';
      fakeBox.textContent = `⚠ ${t(
        locale,
        'dealFakeDiscountLabel',
        res.deal.claimedDiscountPct
      )}`;
      prodCard.appendChild(fakeBox);
    }

    if (res.partialFromDom) {
      const noteBox = document.createElement('div');
      noteBox.className = 'tone-box tone-info';
      noteBox.textContent = `ℹ ${t(locale, 'pdpPartialFromDomNote')}`;
      prodCard.appendChild(noteBox);
    }

    const priceGrid = document.createElement('div');
    priceGrid.className = 'stat-grid-3';
    priceGrid.append(
      makeStatTile(
        t(locale, 'dealMin'),
        formatRawVnd(res.deal.minPrice, locale),
        { paths: ['M12 5v14', 'M19 12l-7 7-7-7'], toneClass: 'ic-green' }
      ),
      makeStatTile(
        t(locale, 'dealAvg'),
        formatRawVnd(res.deal.avgPrice, locale),
        { paths: ['M18 20V10', 'M12 20V4', 'M6 20v-6'], toneClass: 'ic-blue' }
      ),
      makeStatTile(
        t(locale, 'dealMax'),
        formatRawVnd(res.deal.maxPrice, locale),
        { paths: ['M12 19V5', 'M5 12l7-7 7 7'], toneClass: 'ic-red' }
      )
    );
    prodCard.appendChild(priceGrid);

    const soldText = res.soldDisplay || res.historicalSold.toLocaleString();
    const stockText =
      res.stock > 0 ? res.stock.toLocaleString() : res.stockDisplay || '—';

    const healthGrid = document.createElement('div');
    healthGrid.className = 'stat-grid-3';
    healthGrid.append(
      makeStatTile(t(locale, 'productSoldLabel'), soldText, {
        paths: [
          'M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z',
          'M3 6h18',
          'M16 10a4 4 0 0 1-8 0',
        ],
        toneClass: 'ic-indigo',
      }),
      makeStatTile(
        t(locale, 'productRatingLabel'),
        `${res.ratingStar.toFixed(1)}★ (${res.ratingCount.toLocaleString()})`,
        {
          paths: [
            'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
          ],
          toneClass: 'ic-amber',
        }
      ),
      makeStatTile(t(locale, 'productStockLabel'), stockText, {
        paths: [
          'M16.5 9.4l-9-5.19',
          'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z',
          'M3.27 6.96L12 12.01l8.73-5.05',
          'M12 22.08V12',
        ],
        toneClass: 'ic-teal',
      })
    );
    prodCard.appendChild(healthGrid);

    const filteredPts = filterSparkPoints(res.history, insightsRange);
    const sparkWrap = document.createElement('div');
    sparkWrap.className = 'spark-wrap';
    const sparkHead = document.createElement('div');
    sparkHead.className = 'spark-head';
    const sparkTitle = document.createElement('span');
    sparkTitle.textContent = `${t(locale, 'pwHistoryTitle')} (${filteredPts.length} pts)`;

    const rangePills = document.createElement('div');
    rangePills.className = 'range-pills';
    const ranges: Array<{ id: HistoryRange; key: 'pwRange7d' | 'pwRange1m' | 'pwRange3m' | 'pwRangeAll' }> = [
      { id: '7d', key: 'pwRange7d' },
      { id: '1m', key: 'pwRange1m' },
      { id: '3m', key: 'pwRange3m' },
      { id: 'all', key: 'pwRangeAll' },
    ];
    for (const r of ranges) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `range-pill ${insightsRange === r.id ? 'active' : ''}`;
      btn.textContent = t(locale, r.key);
      btn.addEventListener('click', () => {
        insightsRange = r.id;
        updateAllViews();
      });
      rangePills.appendChild(btn);
    }

    sparkHead.append(sparkTitle, rangePills);
    sparkWrap.appendChild(sparkHead);

    const svgSpark = renderSparklineSvg(filteredPts, locale);
    if (svgSpark) {
      sparkWrap.appendChild(svgSpark);
    } else {
      const emptyHist = document.createElement('div');
      emptyHist.className = 'meta-note';
      emptyHist.style.marginBottom = '0';
      emptyHist.textContent = t(locale, 'pwHistoryEmpty');
      sparkWrap.appendChild(emptyHist);
    }
    prodCard.appendChild(sparkWrap);

    // Inline Price Alert Target Input (Mua Thong Minh PriceAlertSection parity)
    const targetBar = document.createElement('div');
    targetBar.className = 'target-bar';
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '0';
    input.step = '1000';
    input.className = 'target-input';
    input.placeholder = t(locale, 'pdpTargetInputPlaceholder');
    if (currentTargetVnd && currentTargetVnd > 0) {
      input.value = String(currentTargetVnd);
    }
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'compare-btn primary';
    saveBtn.style.flex = '0 0 auto';
    saveBtn.disabled = targetSaving;
    saveBtn.textContent =
      watchState === 'added'
        ? t(locale, 'pdpTargetUpdateBtn')
        : t(locale, 'pdpTargetTrackBtn');
    saveBtn.addEventListener('click', () => {
      const n = Number(input.value.trim());
      void saveTargetWatch(Number.isFinite(n) && n > 0 ? n : null);
    });
    targetBar.append(input, saveBtn);
    prodCard.appendChild(targetBar);

    return prodCard;
  }

  function formatAgeDuration(sinceSec: number | undefined, loc: Locale): string {
    if (!sinceSec || !Number.isFinite(sinceSec) || sinceSec <= 0) return '—';
    const diffMs = Date.now() - sinceSec * 1000;
    if (diffMs <= 0) return '—';
    const totalDays = Math.floor(diffMs / 86_400_000);
    const years = Math.floor(totalDays / 365);
    const months = Math.floor((totalDays % 365) / 30);
    let dur = '';
    if (years > 0 && months > 0) {
      dur = loc === 'en' ? `${years}y ${months}m` : `${years} năm ${months} th`;
    } else if (years > 0) {
      dur = loc === 'en' ? `${years}y` : `${years} năm`;
    } else if (months > 0) {
      dur = loc === 'en' ? `${months} mo` : `${months} tháng`;
    } else {
      const dCount = Math.max(1, totalDays);
      dur = loc === 'en' ? `${dCount}d` : `${dCount} ngày`;
    }
    const dt = new Date(sinceSec * 1000);
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const yyyy = dt.getFullYear();
    return `${dur} (${mm}/${yyyy})`;
  }

  function buildShopTrustCard(res: ProductInsightsResult): HTMLDivElement | null {
    if (!res.shopTrust) return null;
    const trust = res.shopTrust;
    const shopCard = document.createElement('div');
    shopCard.className = 'insight-card';

    const trustHead = document.createElement('div');
    trustHead.className = 'trust-head';
    const shopLink = document.createElement('a');
    shopLink.className = 'insight-title-link';
    shopLink.href = shopeeShopUrl(trust.shopId, trust.username);
    shopLink.target = '_blank';
    shopLink.rel = 'noopener noreferrer';
    shopLink.textContent = `${t(locale, 'shopTrustTitle')}: ${trust.name}`;

    const chips = document.createElement('div');
    chips.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
    const badgeChip = document.createElement('span');
    badgeChip.className = 'pill-chip';
    badgeChip.textContent = trust.isOfficialShop
      ? t(locale, 'shopBadgeMall')
      : trust.isPreferredPlus
      ? t(locale, 'shopBadgePreferredPlus')
      : trust.isPreferred
      ? t(locale, 'shopBadgePreferred')
      : t(locale, 'shopBadgeStandard');

    const scoreChip = document.createElement('span');
    scoreChip.className = `pill-chip tone-${trust.trustTone}`;
    scoreChip.textContent = `${t(locale, 'shopTrustScoreLabel')}: ${
      trust.trustScore
    }/100`;

    chips.append(badgeChip, scoreChip);
    trustHead.append(shopLink, chips);
    shopCard.appendChild(trustHead);

    const trustGrid = document.createElement('div');
    trustGrid.className = 'stat-grid-3';
    trustGrid.append(
      makeStatTile(t(locale, 'shopRatingLabel'), `${trust.ratingStar.toFixed(1)}★`, {
        paths: [
          'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
        ],
        toneClass: 'ic-amber',
      }),
      makeStatTile(t(locale, 'shopResponseLabel'), `${trust.responseRate}%`, {
        paths: [
          'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z',
        ],
        toneClass: 'ic-green',
      }),
      makeStatTile(
        t(locale, 'shopFollowersLabel'),
        trust.followerCount.toLocaleString(),
        {
          paths: [
            'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2',
            'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
            'M23 21v-2a4 4 0 0 0-3-3.87',
            'M16 3.13a4 4 0 0 1 0 7.75',
          ],
          toneClass: 'ic-violet',
        }
      )
    );
    shopCard.appendChild(trustGrid);

    const hasReviews =
      reviewScanResult !== null &&
      reviewScanResult.itemId === res.itemId &&
      reviewScanResult.reviews.length > 0;
    const timeline = analyzeProductTimeline({
      reviews: hasReviews && reviewScanResult ? reviewScanResult.reviews : [],
      productCreatedAtSec: res.productCreatedAtSec,
      historicalSold: res.historicalSold,
      monthlySold: res.monthlySold,
      locale,
    });

    const avgOrdersText =
      timeline.avgMonthlyOrdersEst !== null
        ? `~${timeline.avgMonthlyOrdersEst.toLocaleString()} ${
            locale === 'en' ? '/mo' : 'đơn/th'
          }`
        : timeline.recentMonthlySold && timeline.recentMonthlySold > 0
        ? `${timeline.recentMonthlySold.toLocaleString()} ${
            locale === 'en' ? '/30d' : 'đơn/30ng'
          }`
        : '—';

    const ageGrid = document.createElement('div');
    ageGrid.className = 'stat-grid-3';
    const shopAgeTile = makeStatTile(
      t(locale, 'shopAgeLabel'),
      formatAgeDuration(trust.joinedAtSec, locale),
      {
        paths: [
          'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
          'M9 22V12h6v10',
        ],
        toneClass: 'ic-blue',
      }
    );
    if (trust.joinedAtSec) {
      shopAgeTile.title = formatDate(trust.joinedAtSec, locale);
    }

    const prodAgeTile = makeStatTile(
      t(locale, 'productAgeLabel'),
      formatAgeDuration(res.productCreatedAtSec, locale),
      {
        paths: [
          'M8 2v4',
          'M16 2v4',
          'M3 10h18',
          'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
        ],
        toneClass: 'ic-indigo',
      }
    );
    if (res.productCreatedAtSec) {
      prodAgeTile.title = formatDate(res.productCreatedAtSec, locale);
    }

    const avgOrdersTile = makeStatTile(
      t(locale, 'avgOrdersPerMonthLabel'),
      avgOrdersText,
      {
        paths: ['M23 6l-9.5 9.5-5-5L1 18', 'M17 6h6v6'],
        toneClass: 'ic-teal',
      },
      timeline.avgMonthlyOrdersEst !== null && timeline.avgMonthlyOrdersEst >= 20
        ? 'val-tone-info'
        : ''
    );
    if (timeline.recentMonthlySold && timeline.recentMonthlySold > 0) {
      avgOrdersTile.title =
        locale === 'en'
          ? `30d sold: ${timeline.recentMonthlySold.toLocaleString()}`
          : `Đã bán 30 ngày gần đây: ${timeline.recentMonthlySold.toLocaleString()}`;
    }

    ageGrid.append(shopAgeTile, prodAgeTile, avgOrdersTile);
    shopCard.appendChild(ageGrid);

    const tlBox = document.createElement('div');
    tlBox.className = 'timeline-box';

    const tlHead = document.createElement('div');
    tlHead.className = 'timeline-head';
    const tlTitle = document.createElement('span');
    tlTitle.className = 'timeline-title';
    tlTitle.append(
      svgEl(
        ['M3 3v18h18', 'M18 17V9', 'M13 17V5', 'M8 17v-3'],
        '',
        14
      ),
      Object.assign(document.createElement('span'), {
        textContent: t(locale, 'timelineTitle'),
      })
    );
    tlHead.appendChild(tlTitle);

    if (!hasReviews) {
      if (reviewScanning && stayOnOverviewScan) {
        const progChip = document.createElement('span');
        progChip.className = 'pill-chip tone-info';
        progChip.textContent = t(
          locale,
          'timelineBtnScanning',
          reviewFetched.toLocaleString(),
          reviewTargetTotal > 0 ? reviewTargetTotal.toLocaleString() : '...',
          reviewPct
        );
        const stopBtn = document.createElement('button');
        stopBtn.type = 'button';
        stopBtn.className = 'compare-btn';
        stopBtn.style.cssText = 'border-color:var(--danger);color:var(--danger);padding:4px 9px;';
        stopBtn.textContent = t(locale, 'auditBtnStop');
        stopBtn.addEventListener('click', () => {
          void sendMessage('abortReviewScan', undefined);
        });
        const actRow = document.createElement('div');
        actRow.className = 'timeline-actions';
        actRow.style.marginTop = '0';
        actRow.append(progChip, stopBtn);
        tlHead.appendChild(actRow);
      } else {
        const scanBtn = document.createElement('button');
        scanBtn.type = 'button';
        scanBtn.className = 'compare-btn primary';
        scanBtn.style.cssText = 'flex:0 0 auto;padding:5px 10px;';
        scanBtn.disabled = reviewScanning;
        scanBtn.append(
          svgEl(['M23 6l-9.5 9.5-5-5L1 18', 'M17 6h6v6'], '', 13),
          Object.assign(document.createElement('span'), {
            textContent: t(locale, 'timelineBtnAnalyze'),
          })
        );
        scanBtn.addEventListener('click', () => {
          void handleReviewStats(false, false, true);
        });
        tlHead.appendChild(scanBtn);
      }
    }

    tlBox.appendChild(tlHead);

    if (hasReviews && timeline.months.length > 0) {
      const barsWrap = document.createElement('div');
      barsWrap.className = 'timeline-bars';
      const maxCount = Math.max(
        1,
        ...timeline.months.map((m) => m.reviewCount)
      );

      for (const m of timeline.months) {
        const col = document.createElement('div');
        col.className = 'timeline-col';
        const orderSuffix =
          m.estOrders !== null
            ? ` (~${m.estOrders.toLocaleString()} ${
                locale === 'en' ? 'orders' : 'đơn'
              })`
            : '';
        col.title = t(
          locale,
          'timelineMonthTooltip',
          m.label,
          m.reviewCount,
          orderSuffix
        );

        const topVal = document.createElement('span');
        topVal.className = `timeline-val ${m.isSpike ? 'spike' : ''}`.trim();
        topVal.textContent =
          m.estOrders !== null ? `~${m.estOrders}` : String(m.reviewCount);

        const bar = document.createElement('div');
        bar.className = `timeline-bar ${m.isSpike ? 'spike' : ''}`.trim();
        bar.style.height = `${Math.max(
          5,
          Math.round((m.reviewCount / maxCount) * 60)
        )}px`;

        const lbl = document.createElement('span');
        lbl.className = `timeline-lbl ${m.isSpike ? 'spike' : ''}`.trim();
        lbl.textContent = m.label;

        col.append(topVal, bar, lbl);
        barsWrap.appendChild(col);
      }
      tlBox.appendChild(barsWrap);

      const note = document.createElement('div');
      note.className = 'meta-note';
      note.style.cssText = 'margin:6px 0 0;font-size:11px;';
      note.textContent = t(
        locale,
        'timelineChartNote',
        timeline.totalTimelineReviews.toLocaleString(),
        res.historicalSold > 0
          ? res.historicalSold.toLocaleString()
          : res.soldDisplay || '0'
      );
      tlBox.appendChild(note);

      if (timeline.spikeMonths.length > 0) {
        const pillsWrap = document.createElement('div');
        pillsWrap.className = 'timeline-spike-pills';
        for (const sp of timeline.spikeMonths) {
          const pill = document.createElement('span');
          pill.className = `pill-chip ${
            sp.ratioVsAvg >= 2.5 ? 'tone-danger' : 'tone-warning'
          }`;
          pill.textContent = `${sp.label}: ${t(
            locale,
            'timelineSpikeTag',
            sp.ratioVsAvg.toFixed(1),
            sp.reviewCount,
            sp.estOrders !== null ? sp.estOrders.toLocaleString() : '?'
          )}`;
          pillsWrap.appendChild(pill);
        }
        tlBox.appendChild(pillsWrap);
      }

      const summaryRow = document.createElement('div');
      if (timeline.peakWindow) {
        summaryRow.className = `audit-sig-item ${
          timeline.spikeMonths.length > 0 ? 'tone-warning' : 'tone-info'
        }`;
        summaryRow.style.marginTop = '8px';
        summaryRow.append(
          svgEl(['M13 2L3 14h9l-1 8 10-12h-9l1-8z'], '', 13),
          Object.assign(document.createElement('span'), {
            textContent: t(
              locale,
              'timelinePeakWindow',
              timeline.peakWindow.startDate,
              timeline.peakWindow.endDate,
              timeline.peakWindow.count,
              timeline.peakWindow.sharePct
            ),
          })
        );
      } else {
        summaryRow.className = 'audit-sig-item tone-success';
        summaryRow.style.marginTop = '8px';
        summaryRow.append(
          svgEl(['M20 6L9 17l-5-5'], '', 13),
          Object.assign(document.createElement('span'), {
            textContent: t(
              locale,
              'timelineNoSpike',
              timeline.avgReviewsPerMonth
            ),
          })
        );
      }
      tlBox.appendChild(summaryRow);
    }

    shopCard.appendChild(tlBox);
    return shopCard;
  }

  function renderOfferRow(offer: BetterPriceOffer): HTMLDivElement {
    const offerKey = `${offer.shopId}:${offer.itemId}`;
    const row = document.createElement('div');
    row.className = offer.isAffiliate ? 'compare-item is-affiliate' : 'compare-item';
    if (offer.image) {
      const thumb = document.createElement('img');
      thumb.className = 'compare-thumb';
      thumb.src = shopeeImageUrl(offer.image);
      thumb.alt = offer.name;
      thumb.loading = 'lazy';
      row.appendChild(thumb);
    }
    const cmeta = document.createElement('div');
    cmeta.className = 'compare-meta';
    const olink = document.createElement('a');
    olink.className = 'insight-title-link';
    olink.href = offer.productUrl || shopeeProductUrl(offer.shopId, offer.itemId);
    olink.target = '_blank';
    olink.rel = 'noopener noreferrer';
    olink.textContent = offer.name;

    const sub = document.createElement('div');
    sub.className = 'compare-sub';
    const priceSpan = document.createElement('strong');
    priceSpan.style.color = 'var(--primary)';
    priceSpan.textContent =
      offer.priceMax && offer.priceMax > offer.price
        ? `${formatRawVnd(offer.price, locale)} - ${formatRawVnd(offer.priceMax, locale)}`
        : formatRawVnd(offer.price, locale);
    sub.appendChild(priceSpan);

    if (offer.matchGroup) {
      const matchBadge = document.createElement('span');
      matchBadge.className = `pill-chip ${
        offer.matchGroup === 'same_model' ? 'tone-info' : 'tone-neutral'
      }`;
      matchBadge.textContent =
        offer.matchGroup === 'same_model'
          ? t(locale, 'affSameModelBadge')
          : t(locale, 'affSimilarBadge');
      sub.appendChild(matchBadge);
    }

    if (offer.savingsAmount > 0) {
      const saveBadge = document.createElement('span');
      saveBadge.className = 'pill-chip tone-success';
      saveBadge.textContent = t(
        locale,
        'compareSaveBadge',
        formatRawVnd(offer.savingsAmount, locale)
      );
      sub.appendChild(saveBadge);
    }

    if (offer.isAffiliate) {
      const affBadge = document.createElement('span');
      affBadge.className = 'pill-chip tone-warning';
      affBadge.textContent = t(locale, 'affBadgeLabel');
      sub.appendChild(affBadge);
    }

    const statSpan = document.createElement('span');
    statSpan.style.color = 'var(--muted)';
    statSpan.textContent = `${offer.ratingStar.toFixed(1)}★ · ${offer.historicalSold}`;
    sub.appendChild(statSpan);

    cmeta.append(olink, sub);
    row.appendChild(cmeta);

    if (offer.isAffiliate && offer.affiliateAvailable && offer.offerId && offer.sourceCode) {
      const offerBtn = document.createElement('button');
      offerBtn.type = 'button';
      offerBtn.className = 'aff-offer-btn';
      offerBtn.disabled = openingOfferKey === offerKey;
      offerBtn.textContent =
        openingOfferKey === offerKey
          ? t(locale, 'affOpeningOffer')
          : t(locale, 'affOpenOfferBtn');
      offerBtn.addEventListener('click', () => void handleOpenAffiliateOffer(offer));
      row.appendChild(offerBtn);
    }

    return row;
  }

  function buildConsentPromptCard(): HTMLDivElement {
    const box = document.createElement('div');
    box.className = 'aff-consent-box';
    const title = document.createElement('div');
    title.style.cssText = 'font-weight:700;margin-bottom:4px;';
    title.textContent = t(locale, 'affConsentTitle');
    const desc = document.createElement('div');
    desc.style.cssText = 'color:var(--muted);line-height:1.45;margin-bottom:8px;';
    desc.textContent = t(locale, 'affConsentDesc');
    const acceptBtn = document.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.className = 'compare-btn primary';
    acceptBtn.textContent = t(locale, 'affConsentAccept');
    acceptBtn.addEventListener('click', () => void handleAcceptAffiliateConsent());
    box.append(title, desc, acceptBtn);
    return box;
  }

  function buildTopAffiliateStrip(): HTMLDivElement | null {
    if (
      !affiliateEnabled ||
      !affiliateAutoPdpEnabled ||
      !affiliateConsentAccepted
    ) {
      return null;
    }
    if (!pdpAutoLoading && pdpAutoOffers.length === 0) {
      return null;
    }

    const strip = document.createElement('div');
    strip.className = 'aff-top-strip';

    const head = document.createElement('div');
    head.className = 'aff-top-head';
    const title = document.createElement('div');
    title.className = 'aff-top-title';
    title.textContent = `🔥 ${t(locale, 'affRecommendTitle')}`;
    head.appendChild(title);
    strip.appendChild(head);

    if (pdpAutoLoading && pdpAutoOffers.length === 0) {
      const skGrid = document.createElement('div');
      skGrid.className = 'aff-top-grid';
      for (let i = 0; i < 5; i++) {
        const sk = document.createElement('div');
        sk.className = 'compare-skeleton';
        sk.style.height = '92px';
        skGrid.appendChild(sk);
      }
      strip.appendChild(skGrid);
      return strip;
    }

    const grid = document.createElement('div');
    grid.className = 'aff-top-grid';
    for (const offer of pdpAutoOffers.slice(0, 5)) {
      const offerKey = `${offer.shopId}:${offer.itemId}`;
      const card = document.createElement('div');
      card.className = offer.isAffiliate ? 'aff-top-card is-affiliate' : 'aff-top-card';

      const top = document.createElement('div');
      top.className = 'aff-top-card-top';
      if (offer.image) {
        const img = document.createElement('img');
        img.className = 'aff-top-card-img';
        img.src = shopeeImageUrl(offer.image);
        img.alt = offer.name;
        img.loading = 'lazy';
        top.appendChild(img);
      }
      const nameLink = document.createElement('a');
      nameLink.className = 'aff-top-card-name';
      nameLink.href = offer.productUrl || shopeeProductUrl(offer.shopId, offer.itemId);
      nameLink.target = '_blank';
      nameLink.rel = 'noopener noreferrer';
      nameLink.textContent = offer.name;
      top.appendChild(nameLink);
      card.appendChild(top);

      const mid = document.createElement('div');
      mid.style.cssText = 'display:flex;align-items:center;gap:4px;flex-wrap:wrap;font-size:11px;';
      const priceEl = document.createElement('strong');
      priceEl.style.color = 'var(--primary)';
      priceEl.textContent = formatRawVnd(offer.price, locale);
      mid.appendChild(priceEl);
      if (offer.isAffiliate) {
        const badge = document.createElement('span');
        badge.className = 'pill-chip tone-warning';
        badge.textContent = t(locale, 'affBadgeLabel');
        mid.appendChild(badge);
      } else if (offer.matchGroup === 'same_model') {
        const badge = document.createElement('span');
        badge.className = 'pill-chip tone-info';
        badge.textContent = t(locale, 'affSameModelBadge');
        mid.appendChild(badge);
      }
      if (offer.savingsAmount > 0) {
        const saveBadge = document.createElement('span');
        saveBadge.className = 'pill-chip tone-success';
        saveBadge.textContent = t(
          locale,
          'compareSaveBadge',
          formatRawVnd(offer.savingsAmount, locale)
        );
        mid.appendChild(saveBadge);
      }
      card.appendChild(mid);

      const foot = document.createElement('div');
      foot.className = 'aff-top-card-foot';
      const stat = document.createElement('span');
      stat.style.cssText = 'font-size:10.5px;color:var(--muted);';
      stat.textContent = `${offer.ratingStar.toFixed(1)}★ · ${offer.historicalSold}`;
      foot.appendChild(stat);

      if (offer.isAffiliate && offer.affiliateAvailable && offer.offerId && offer.sourceCode) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'aff-offer-btn';
        btn.style.cssText = 'padding:3px 8px;font-size:10.5px;';
        btn.disabled = openingOfferKey === offerKey;
        btn.textContent =
          openingOfferKey === offerKey
            ? t(locale, 'affOpeningOffer')
            : t(locale, 'affOpenOfferBtn');
        btn.addEventListener('click', () => void handleOpenAffiliateOffer(offer));
        foot.appendChild(btn);
      }
      card.appendChild(foot);
      grid.appendChild(card);
    }

    strip.appendChild(grid);
    return strip;
  }

  function buildCompareCard(res: ProductInsightsResult): HTMLDivElement {
    const cmpCard = document.createElement('div');
    cmpCard.className = 'insight-card';
    cmpCard.style.marginBottom = '0';

    const cmpTitle = document.createElement('div');
    cmpTitle.style.cssText = 'font-weight:700;font-size:12px;';
    cmpTitle.textContent = t(locale, 'compareTitle');
    cmpCard.appendChild(cmpTitle);

    const modesBar = document.createElement('div');
    modesBar.className = 'compare-modes';
    const modeItems: Array<{ id: CompareSearchMode; label: string }> = [
      { id: 'compare', label: t(locale, 'compareModeCompare') },
      { id: 'related', label: t(locale, 'compareModeRelated') },
      { id: 'price_asc', label: t(locale, 'compareModePriceAsc') },
    ];
    for (const m of modeItems) {
      const mBtn = document.createElement('button');
      mBtn.type = 'button';
      mBtn.className = `compare-mode-btn ${compareMode === m.id ? 'active' : ''}`;
      mBtn.disabled = compareLoading;
      mBtn.textContent = m.label;
      mBtn.addEventListener('click', () => void handleFindBetterPrices(m.id));
      modesBar.appendChild(mBtn);
    }
    cmpCard.appendChild(modesBar);

    const cmpActions = document.createElement('div');
    cmpActions.className = 'compare-actions';

    const findBtn = document.createElement('button');
    findBtn.type = 'button';
    findBtn.className = 'compare-btn primary';
    findBtn.disabled = compareLoading;
    findBtn.textContent = compareLoading
      ? t(locale, 'compareSearching')
      : t(locale, 'compareFindBtn');
    findBtn.addEventListener('click', () => void handleFindBetterPrices(compareMode));

    const openSearchLink = document.createElement('a');
    openSearchLink.className = 'compare-btn';
    openSearchLink.href = `https://shopee.vn/search?keyword=${encodeURIComponent(
      cleanProductKeyword(res.title)
    )}&order=asc&sortBy=price`;
    openSearchLink.target = '_blank';
    openSearchLink.rel = 'noopener noreferrer';
    openSearchLink.textContent = t(locale, 'compareOpenSearch');

    cmpActions.append(findBtn, openSearchLink);
    cmpCard.appendChild(cmpActions);

    if (affiliateEnabled && !affiliateConsentAccepted) {
      cmpCard.appendChild(buildConsentPromptCard());
    }

    if (offerErrorMsg) {
      const errNote = document.createElement('div');
      errNote.className = 'meta-note';
      errNote.style.cssText = 'margin-top:8px;color:#dc2626;';
      errNote.textContent = offerErrorMsg;
      cmpCard.appendChild(errNote);
    }

    if (compareLoading) {
      const skWrap = document.createElement('div');
      skWrap.className = 'compare-list';
      for (let i = 0; i < 3; i++) {
        const sk = document.createElement('div');
        sk.className = 'compare-skeleton';
        skWrap.appendChild(sk);
      }
      cmpCard.appendChild(skWrap);
      return cmpCard;
    }

    if (compareData) {
      if (compareData.offers.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'meta-note';
        empty.style.cssText = 'margin-top:10px;margin-bottom:0;';
        empty.textContent = t(locale, 'compareEmpty');
        cmpCard.appendChild(empty);
      } else {
        const list = document.createElement('div');
        list.className = 'compare-list';

        if (compareMode === 'compare') {
          const sameModel = compareData.offers.filter((o) => o.matchGroup === 'same_model');
          const alternatives = compareData.offers.filter((o) => o.matchGroup !== 'same_model');
          if (sameModel.length > 0) {
            const gTitle = document.createElement('div');
            gTitle.className = 'aff-group-title';
            gTitle.textContent = t(locale, 'compareGroupSameModel');
            list.appendChild(gTitle);
            for (const offer of sameModel) list.appendChild(renderOfferRow(offer));
          }
          if (alternatives.length > 0) {
            const gTitle = document.createElement('div');
            gTitle.className = 'aff-group-title';
            gTitle.textContent = t(locale, 'compareGroupAlternative');
            list.appendChild(gTitle);
            for (const offer of alternatives) list.appendChild(renderOfferRow(offer));
          }
        } else {
          for (const offer of compareData.offers) {
            list.appendChild(renderOfferRow(offer));
          }
        }
        cmpCard.appendChild(list);
      }
    }

    return cmpCard;
  }

  function buildAuditResultCard(
    audit: ReviewPurchaseAudit,
    resData: ReviewScanResult
  ): HTMLDivElement {
    const card = document.createElement('div');
    card.className = 'audit-card-rich';

    const ringColor =
      audit.verdictTone === 'success'
        ? '#16a34a'
        : audit.verdictTone === 'danger'
        ? '#dc2626'
        : '#d97706';

    const hero = document.createElement('div');
    hero.className = `audit-hero tone-${audit.verdictTone}`;

    const ringOuter = document.createElement('div');
    ringOuter.className = 'audit-ring-outer';
    ringOuter.style.background = `conic-gradient(${ringColor} ${
      audit.overallScore * 3.6
    }deg, var(--border) 0deg)`;
    const ringInner = document.createElement('div');
    ringInner.className = 'audit-ring-inner';
    const scoreSpan = document.createElement('span');
    scoreSpan.className = 'audit-ring-num';
    scoreSpan.style.color = ringColor;
    scoreSpan.textContent = String(audit.overallScore);
    const denomSpan = document.createElement('span');
    denomSpan.className = 'audit-ring-denom';
    denomSpan.textContent = '/100';
    ringInner.append(scoreSpan, denomSpan);
    ringOuter.appendChild(ringInner);

    const meta = document.createElement('div');
    meta.style.cssText = 'flex:1;min-width:0;display:flex;flex-direction:column;gap:5px;';

    const chips = document.createElement('div');
    chips.className = 'pro-inline-row';

    const verdictChip = document.createElement('span');
    verdictChip.className = `audit-badge-solid tone-${audit.verdictTone}`;
    const vIcon =
      audit.verdict === 'buy'
        ? svgEl(['M20 6L9 17l-5-5'], '', 12)
        : audit.verdict === 'avoid'
        ? svgEl(['M12 9v4', 'M12 17h.01', 'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z'], '', 12)
        : svgEl(['M12 8v4', 'M12 16h.01', 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z'], '', 12);
    const vTxt = document.createElement('span');
    vTxt.textContent =
      audit.verdict === 'buy'
        ? t(locale, 'auditVerdictBuy')
        : audit.verdict === 'avoid'
        ? t(locale, 'auditVerdictAvoid')
        : t(locale, 'auditVerdictCaution');
    verdictChip.append(vIcon, vTxt);

    const seedTone =
      audit.seedingRiskLevel === 'high'
        ? 'danger'
        : audit.seedingRiskLevel === 'moderate'
        ? 'warning'
        : 'success';
    const seedChip = document.createElement('span');
    seedChip.className = `pill-chip tone-${seedTone}`;
    seedChip.textContent =
      audit.seedingRiskLevel === 'high'
        ? t(locale, 'auditSeedingHigh', audit.seedingRiskScore)
        : audit.seedingRiskLevel === 'moderate'
        ? t(locale, 'auditSeedingModerate', audit.seedingRiskScore)
        : t(locale, 'auditSeedingLow', audit.seedingRiskScore);

    chips.append(verdictChip, seedChip);

    if (audit.avgStarOverall > 0) {
      const starSummaryChip = document.createElement('span');
      starSummaryChip.className = 'pill-chip tone-info';
      starSummaryChip.textContent = `${audit.avgStarOverall.toFixed(2)}★ · ${audit.badStarPct}% 1-2★`;
      chips.appendChild(starSummaryChip);
    }

    const covRow = document.createElement('div');
    covRow.className = 'audit-cov-row';
    const covLine = document.createElement('span');
    covLine.className = 'meta-note';
    covLine.style.marginBottom = '0';
    covLine.textContent = t(
      locale,
      'auditCoverageLabel',
      audit.scannedCount.toLocaleString(),
      audit.target45Count.toLocaleString(),
      audit.coveragePct
    );
    const covTrack = document.createElement('div');
    covTrack.className = 'audit-cov-track';
    const covFill = document.createElement('div');
    covFill.className = 'audit-cov-fill';
    covFill.style.width = `${Math.min(100, Math.max(4, audit.coveragePct))}%`;
    covTrack.appendChild(covFill);
    covRow.append(covLine, covTrack);

    meta.append(chips, covRow);
    hero.append(ringOuter, meta);
    card.appendChild(hero);

    const dupTone =
      audit.seedingMetrics.duplicateCommentCount === 0
        ? 'ic-green'
        : audit.seedingMetrics.duplicateCommentPct >= 15
        ? 'ic-red'
        : 'ic-amber';
    const lowTone =
      audit.seedingMetrics.lowEffortPct >= 65
        ? 'ic-red'
        : audit.seedingMetrics.lowEffortPct >= 35
        ? 'ic-amber'
        : 'ic-blue';
    const burstTone =
      audit.seedingMetrics.peakDaySharePct >= 28 && audit.scannedCount >= 20
        ? 'ic-red'
        : 'ic-indigo';
    const mediaTone = audit.withMediaPct >= 15 ? 'ic-teal' : 'ic-amber';
    const imgDupTone = audit.seedingMetrics.reusedImageCount > 0 ? 'ic-red' : 'ic-green';
    const replyTone = audit.sellerReplyRatePct >= 40 ? 'ic-green' : 'ic-violet';

    const grid = document.createElement('div');
    grid.className = 'stat-grid-3';
    grid.style.marginTop = '10px';
    grid.append(
      makeStatTile(
        t(locale, 'auditMetricDup'),
        `${audit.seedingMetrics.duplicateCommentCount} (${audit.seedingMetrics.duplicateCommentPct}%)`,
        {
          paths: ['M8 8h8', 'M8 12h8', 'M8 16h5', 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'],
          toneClass: dupTone,
        },
        audit.seedingMetrics.duplicateCommentCount === 0
          ? 'val-tone-success'
          : audit.seedingMetrics.duplicateCommentPct >= 15
          ? 'val-tone-danger'
          : 'val-tone-warning'
      ),
      makeStatTile(
        t(locale, 'auditMetricLowEffort'),
        `${audit.seedingMetrics.lowEffortPct}%`,
        {
          paths: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
          toneClass: lowTone,
        },
        audit.seedingMetrics.lowEffortPct >= 65
          ? 'val-tone-danger'
          : audit.seedingMetrics.lowEffortPct >= 35
          ? 'val-tone-warning'
          : ''
      ),
      makeStatTile(
        t(locale, 'auditMetricBurst'),
        `${audit.seedingMetrics.peakDayCount} (${audit.seedingMetrics.peakDaySharePct}%)`,
        {
          paths: ['M8 2v4', 'M16 2v4', 'M3 10h18', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'],
          toneClass: burstTone,
        },
        audit.seedingMetrics.peakDaySharePct >= 28 && audit.scannedCount >= 20
          ? 'val-tone-danger'
          : ''
      ),
      makeStatTile(
        t(locale, 'auditMetricMedia'),
        `${audit.withMediaPct}%`,
        {
          paths: ['M4 4h16v16H4z', 'M8.5 8.5a1 1 0 1 0 0 .01', 'M21 15l-5-5L5 21'],
          toneClass: mediaTone,
        },
        audit.withMediaPct >= 15 ? 'val-tone-success' : 'val-tone-warning'
      ),
      makeStatTile(
        t(locale, 'auditMetricImagesDup'),
        String(audit.seedingMetrics.reusedImageCount),
        {
          paths: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'],
          toneClass: imgDupTone,
        },
        audit.seedingMetrics.reusedImageCount > 0 ? 'val-tone-danger' : 'val-tone-success'
      ),
      makeStatTile(
        t(locale, 'auditMetricReply'),
        `${audit.sellerReplyRatePct}%`,
        {
          paths: ['M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z'],
          toneClass: replyTone,
        },
        audit.sellerReplyRatePct >= 40 ? 'val-tone-success' : ''
      )
    );
    card.appendChild(grid);

    const sigList = document.createElement('div');
    sigList.className = 'audit-sig-list';
    for (const sig of [...audit.priceSignals, ...audit.signals]) {
      const box = document.createElement('div');
      box.className = `audit-sig-item tone-${sig.tone}`;
      const icPaths =
        sig.tone === 'success'
          ? ['M20 6L9 17l-5-5']
          : sig.tone === 'danger'
          ? ['M12 9v4', 'M12 17h.01', 'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z']
          : sig.tone === 'warning'
          ? ['M12 9v4', 'M12 17h.01', 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z']
          : ['M12 16v-4', 'M12 8h.01', 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z'];
      const ic = svgEl(icPaths, '', 14);
      ic.style.flexShrink = '0';
      const txt = document.createElement('span');
      txt.textContent = t(
        locale,
        sig.key as TranslationKey,
        ...(sig.params ?? [])
      );
      box.append(ic, txt);
      sigList.appendChild(box);
    }
    card.appendChild(sigList);

    if (audit.prosTopics.length > 0 || audit.consTopics.length > 0) {
      const tGrid = document.createElement('div');
      tGrid.className = 'audit-topics-grid';
      const maxTopicCount = Math.max(
        1,
        ...audit.prosTopics.map((x) => x.count),
        ...audit.consTopics.map((x) => x.count)
      );

      const makeTopicBox = (
        titleText: string,
        kind: 'pros' | 'cons',
        topics: typeof audit.prosTopics
      ) => {
        const box = document.createElement('div');
        box.className = `audit-topic-card ${kind}`;
        const th = document.createElement('div');
        th.className = 'audit-topic-head';
        th.style.color = kind === 'pros' ? 'var(--success)' : 'var(--danger)';
        th.append(
          svgEl(
            kind === 'pros'
              ? ['M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3H14z', 'M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3']
              : ['M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z', 'M12 9v4', 'M12 17h.01'],
            '',
            14
          ),
          Object.assign(document.createElement('span'), { textContent: titleText })
        );
        box.appendChild(th);

        if (topics.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'meta-note';
          empty.style.marginBottom = '0';
          empty.textContent = '—';
          box.appendChild(empty);
        } else {
          for (const tp of topics) {
            const row = document.createElement('div');
            row.className = 'audit-topic-row';
            const top = document.createElement('div');
            top.className = 'audit-topic-top';
            const lbl = document.createElement('span');
            lbl.textContent = t(locale, tp.topicKey as TranslationKey);
            const cnt = document.createElement('span');
            cnt.className = `audit-topic-count ${kind}`;
            cnt.textContent = String(tp.count);
            top.append(lbl, cnt);

            const track = document.createElement('div');
            track.className = 'audit-topic-bar';
            const fill = document.createElement('div');
            fill.className = `audit-topic-bar-fill ${kind}`;
            fill.style.width = `${Math.max(8, Math.round((tp.count / maxTopicCount) * 100))}%`;
            track.appendChild(fill);
            row.append(top, track);
            box.appendChild(row);
          }
        }
        return box;
      };

      tGrid.append(
        makeTopicBox(t(locale, 'auditProsTitle'), 'pros', audit.prosTopics),
        makeTopicBox(t(locale, 'auditConsTitle'), 'cons', audit.consTopics)
      );
      card.appendChild(tGrid);
    }

    const renderQuoteBlock = (
      titleText: string,
      quotes: typeof audit.notableReviews.caveats4Star,
      isDanger: boolean
    ) => {
      const sec = document.createElement('div');
      sec.className = 'audit-quotes-sec';
      const head = document.createElement('div');
      head.className = 'audit-quotes-title';
      head.style.color = isDanger ? 'var(--danger)' : 'var(--warning)';
      head.append(
        svgEl(
          isDanger
            ? ['M12 9v4', 'M12 17h.01', 'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z']
            : ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
          '',
          13
        ),
        Object.assign(document.createElement('span'), { textContent: titleText })
      );
      sec.appendChild(head);

      for (const q of quotes) {
        const qBox = document.createElement('div');
        qBox.className = `audit-quote-box ${isDanger ? 'danger' : ''}`;

        const qHead = document.createElement('div');
        qHead.className = 'audit-quote-head';
        const starPill = document.createElement('span');
        starPill.className = 'audit-star-pill';
        starPill.textContent = `${q.ratingStar}★`;
        const authSpan = document.createElement('strong');
        authSpan.style.fontSize = '11.5px';
        authSpan.textContent = q.reason ? `${q.reason} · ${q.author}` : q.author;
        qHead.append(starPill, authSpan);
        if (q.variant) {
          const varPill = document.createElement('span');
          varPill.className = 'audit-variant-pill';
          varPill.textContent = q.variant;
          qHead.appendChild(varPill);
        }
        qBox.appendChild(qHead);

        const linesWrap = document.createElement('div');
        linesWrap.className = 'audit-quote-lines';
        const rawLines = q.comment
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        for (const line of rawLines.length > 0 ? rawLines : [q.comment]) {
          const colonIdx = line.indexOf(':');
          if (colonIdx > 0 && colonIdx <= 26) {
            const row = document.createElement('div');
            row.className = 'audit-quote-kv';
            const k = document.createElement('span');
            k.className = 'audit-quote-k';
            k.textContent = `${line.slice(0, colonIdx).trim()}:`;
            const v = document.createElement('span');
            v.textContent = line.slice(colonIdx + 1).trim();
            row.append(k, v);
            linesWrap.appendChild(row);
          } else {
            const row = document.createElement('div');
            row.textContent = line;
            linesWrap.appendChild(row);
          }
        }
        qBox.appendChild(linesWrap);
        sec.appendChild(qBox);
      }
      return sec;
    };

    if (audit.notableReviews.caveats4Star.length > 0) {
      card.appendChild(
        renderQuoteBlock(
          t(locale, 'auditQuotes4Title'),
          audit.notableReviews.caveats4Star.slice(0, 3),
          false
        )
      );
    }

    if (audit.notableReviews.suspiciousSamples.length > 0) {
      card.appendChild(
        renderQuoteBlock(
          t(locale, 'auditQuotesSusTitle'),
          audit.notableReviews.suspiciousSamples.slice(0, 2),
          true
        )
      );
    }

    const actions = document.createElement('div');
    actions.className = 'compare-actions';
    actions.style.marginTop = '12px';

    const aiNote = document.createElement('div');
    aiNote.className = 'meta-note';
    aiNote.style.cssText = 'margin-top:6px;margin-bottom:0;color:var(--info);font-weight:600;display:none;';

    const aiBtnLabel = Object.assign(document.createElement('span'), {
      textContent: t(locale, 'auditAiAnalyzeBtn'),
    });
    const aiBtn = document.createElement('button');
    aiBtn.type = 'button';
    aiBtn.className = 'compare-btn ai';
    aiBtn.append(
      svgEl(
        [
          'M12 3l1.912 5.813a2 2 0 0 0 1.275 1.275L21 12l-5.813 1.912a2 2 0 0 0-1.275 1.275L12 21l-1.912-5.813a2 2 0 0 0-1.275-1.275L3 12l5.813-1.912a2 2 0 0 0 1.275-1.275L12 3z',
        ],
        '',
        14
      ),
      aiBtnLabel
    );
    aiBtn.addEventListener('click', () => {
      if (aiBtn.disabled) return;
      aiBtn.disabled = true;
      aiBtnLabel.textContent = t(locale, 'auditAiUploading');
      aiNote.textContent = t(locale, 'auditAiUploading');
      aiNote.style.display = 'block';
      const fullTitle =
        resData.productTitle ||
        insightsData?.title ||
        document.querySelector('h1')?.textContent?.trim() ||
        document.title.replace(/\s*\|\s*Shopee.*$/i, '').trim() ||
        `Shopee Item #${resData.itemId}`;
      void requestChatGptReviewAnalysis({
        title: fullTitle,
        reviews: resData.reviews,
        summary: resData.summary,
        ratingBreakdown: insightsData?.ratingBreakdown,
        locale,
      })
        .then((res) => {
          if (res.noteUrl) {
            aiNote.textContent = `${t(locale, 'auditAiNoteReady')} `;
            const link = document.createElement('a');
            link.href = res.noteUrl;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.style.cssText = 'color:inherit;text-decoration:underline;word-break:break-all;';
            link.textContent = res.noteUrl;
            aiNote.appendChild(link);
            aiNote.style.display = 'block';
          } else if (res.provider === 'fallback') {
            aiNote.textContent = t(locale, 'auditAiCopiedToast');
            aiNote.style.display = 'block';
          } else {
            aiNote.style.display = 'none';
          }
        })
        .finally(() => {
          aiBtn.disabled = false;
          aiBtnLabel.textContent = t(locale, 'auditAiAnalyzeBtn');
        });
    });

    const csvBtn = document.createElement('button');
    csvBtn.type = 'button';
    csvBtn.className = 'compare-btn teal';
    csvBtn.append(
      svgEl(['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6', 'M8 13h8', 'M8 17h8'], '', 13),
      Object.assign(document.createElement('span'), { textContent: t(locale, 'reviewExportCsv') })
    );
    csvBtn.addEventListener('click', () => {
      exportReviewsCSV(resData.reviews, resData.itemId, locale);
    });
    actions.append(aiBtn, csvBtn);
    card.append(actions, aiNote);

    return card;
  }

  function buildReviewTableBlock(result: ReviewScanResult): HTMLDivElement {
    const wrap = document.createElement('div');

    if (result.phase === 'error') {
      const errBox = document.createElement('div');
      errBox.className = 'tone-box tone-danger';
      errBox.textContent =
        result.errorCode === 'LOGIN_REQUIRED'
          ? t(locale, 'reviewExportBlocked')
          : t(
              locale,
              'reviewExportFailed',
              result.errorMessage ?? result.errorCode ?? ''
            );
      wrap.appendChild(errBox);
    }

    const note = document.createElement('div');
    note.className = 'meta-note';
    note.textContent = `${t(
      locale,
      'pdpReviewScannedCount',
      result.reviews.length
    )} — ${t(locale, 'pdpReviewClickHint')}`;
    wrap.appendChild(note);

    if (autoSelectedName) {
      const banner = document.createElement('div');
      banner.className = 'auto-banner';
      banner.textContent = `${t(
        locale,
        'pdpReviewAutoSelected'
      )} ${autoSelectedName}`;
      wrap.appendChild(banner);
    }

    if (result.variantStats.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'meta-note';
      empty.textContent = t(locale, 'reviewVariantEmpty');
      wrap.appendChild(empty);
      return wrap;
    }

    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    for (const label of [
      t(locale, 'reviewVariantCol'),
      t(locale, 'reviewAvgStarCol'),
      t(locale, 'reviewCountCol'),
    ]) {
      const th = document.createElement('th');
      th.textContent = label;
      hr.appendChild(th);
    }
    thead.appendChild(hr);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    result.variantStats.forEach((row, idx) => {
      const tr = document.createElement('tr');
      tr.className = 'clickable-row';
      tr.addEventListener('click', () => {
        if (selectShopeeVariantOnPage(row.variant)) {
          autoSelectedName = row.variant;
          updateAllViews();
        }
      });

      const tdName = document.createElement('td');
      const nameLine = document.createElement('div');
      nameLine.textContent = row.variant;
      if (idx === 0) {
        const badge = document.createElement('span');
        badge.className = 'top-badge';
        badge.textContent = t(locale, 'reviewVariantTopBadge');
        nameLine.appendChild(badge);
      }
      const track = document.createElement('div');
      track.className = 'bar-track';
      const fill = document.createElement('div');
      fill.className = 'bar-fill';
      fill.style.width = `${Math.min(100, row.percentage)}%`;
      track.appendChild(fill);
      tdName.append(nameLine, track);

      const tdStar = document.createElement('td');
      tdStar.textContent = `${row.avgRating.toFixed(1)}★`;

      const tdCount = document.createElement('td');
      tdCount.textContent = `${row.count} (${row.percentage.toFixed(1)}%)`;

      tr.append(tdName, tdStar, tdCount);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  // ---------- 1. Overlay Modals ----------

  function renderModal(): void {
    modalContainer.dataset.theme = theme;
    modalContainer.textContent = '';
    if ((!reviewModalOpen || !reviewScanResult) && !insightsModalOpen) return;

    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.dataset.theme = theme;
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeAllModals();
    });

    const modal = document.createElement('div');
    modal.className = insightsModalOpen ? 'modal insights-modal' : 'modal';

    const head = document.createElement('div');
    head.className = 'modal-head';
    const title = document.createElement('div');
    title.className = 'modal-title';
    title.textContent = insightsModalOpen
      ? t(locale, 'pdpInsightsModalTitle')
      : t(locale, 'pdpReviewModalTitle');
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'close-btn';
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', closeAllModals);
    head.append(title, closeBtn);

    const body = document.createElement('div');
    body.className = 'modal-body';

    const foot = document.createElement('div');
    foot.className = 'modal-foot';

    if (insightsModalOpen) {
      if (!insightsData || !insightsData.ok) {
        const errBox = document.createElement('div');
        errBox.className = 'tone-box tone-danger';
        errBox.textContent = insightsData?.error || t(locale, 'errorNotFound');
        body.appendChild(errBox);
      } else {
        body.appendChild(buildDealCard(insightsData));
        const shopCard = buildShopTrustCard(insightsData);
        if (shopCard) body.appendChild(shopCard);
        body.appendChild(buildCompareCard(insightsData));
      }

      const closeFootBtn = document.createElement('button');
      closeFootBtn.type = 'button';
      closeFootBtn.className = 'foot-btn primary';
      closeFootBtn.textContent = t(locale, 'pdpReviewClose');
      closeFootBtn.addEventListener('click', closeAllModals);
      foot.appendChild(closeFootBtn);

      modal.append(head, body, foot);
      overlay.appendChild(modal);
      modalContainer.appendChild(overlay);
      return;
    }

    const result = reviewScanResult!;
    body.appendChild(buildReviewTableBlock(result));

    const csvReviewsBtn = document.createElement('button');
    csvReviewsBtn.type = 'button';
    csvReviewsBtn.className = 'foot-btn';
    csvReviewsBtn.textContent = t(locale, 'reviewExportCsv');
    csvReviewsBtn.addEventListener('click', () => {
      exportReviewsCSV(result.reviews, result.itemId, locale);
    });

    const csvVariantsBtn = document.createElement('button');
    csvVariantsBtn.type = 'button';
    csvVariantsBtn.className = 'foot-btn';
    csvVariantsBtn.textContent = t(locale, 'reviewExportVariantsCsv');
    csvVariantsBtn.disabled = result.variantStats.length === 0;
    csvVariantsBtn.addEventListener('click', () => {
      exportVariantStatsCSV(result.variantStats, result.itemId, locale);
    });

    const closeFootBtn = document.createElement('button');
    closeFootBtn.type = 'button';
    closeFootBtn.className = 'foot-btn primary';
    closeFootBtn.textContent = t(locale, 'pdpReviewClose');
    closeFootBtn.addEventListener('click', closeAllModals);

    foot.append(csvReviewsBtn, csvVariantsBtn, closeFootBtn);
    modal.append(head, body, foot);
    overlay.appendChild(modal);
    modalContainer.appendChild(overlay);
  }

  // ---------- 2. Left Floating Dock ----------

  function renderDock(): void {
    dock.dataset.theme = theme;
    dock.textContent = '';
    if (!isPdp) {
      host.style.display = 'none';
      return;
    }
    host.style.display = 'block';

    // 1. Price Watch Button
    const watchBtn = document.createElement('button');
    watchBtn.type = 'button';
    const watchExpanded =
      watchState === 'loading' ||
      watchState === 'success' ||
      watchState === 'error';
    watchBtn.className = `action-pill state-${watchState} ${
      watchExpanded ? 'is-expanded' : ''
    }`;
    watchBtn.disabled = watchState === 'loading' || watchState === 'added';

    const watchLabelText =
      watchState === 'loading'
        ? t(locale, 'priceWatchAdding')
        : watchState === 'success'
        ? t(locale, 'priceWatchPdpSuccess')
        : watchState === 'added'
        ? t(locale, 'priceWatchPdpAdded')
        : watchState === 'error'
        ? t(locale, 'priceWatchPdpError')
        : t(locale, 'priceWatchPdpAdd');
    watchBtn.title =
      watchState === 'error' && watchErrMsg ? watchErrMsg : watchLabelText;

    const watchIcon =
      watchState === 'success'
        ? svgEl(['M5 12l5 5 9-11'])
        : watchState === 'error'
        ? svgEl(['M6 6l12 12', 'M18 6L6 18'])
        : watchState === 'loading'
        ? svgEl(['M21 12a9 9 0 1 1-6.219-8.56'], 'spin')
        : svgEl([
            'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z',
          ]);

    const watchLbl = document.createElement('span');
    watchLbl.className = 'pill-label';
    watchLbl.textContent = watchLabelText;
    watchBtn.append(watchIcon, watchLbl);
    watchBtn.addEventListener('click', () => void handleTrackPrice());
    dock.appendChild(watchBtn);

    // 2. Variant Review Stats Button
    const revBtn = document.createElement('button');
    revBtn.type = 'button';
    revBtn.className = `action-pill btn-review ${
      reviewScanning ? 'is-expanded' : ''
    }`;
    revBtn.disabled = reviewScanning;

    const revLabelText = reviewScanning
      ? reviewPct > 0
        ? `${t(locale, 'pdpReviewScanning')} ${reviewPct}%`
        : `${t(locale, 'pdpReviewScanning')} (${reviewFetched})`
      : t(locale, 'pdpReviewStatsBtn');
    revBtn.title = revLabelText;

    const revIcon = reviewScanning
      ? svgEl(['M21 12a9 9 0 1 1-6.219-8.56'], 'spin')
      : svgEl(['M3 3v18h18', 'M18 17V9', 'M13 17V5', 'M8 17v-3']);

    const revLbl = document.createElement('span');
    revLbl.className = 'pill-label';
    revLbl.textContent = revLabelText;
    revBtn.append(revIcon, revLbl);
    revBtn.addEventListener('click', () => void handleReviewStats(true));
    dock.appendChild(revBtn);

    // 3. Deal & Shop Insights Button
    const insBtn = document.createElement('button');
    insBtn.type = 'button';
    insBtn.className = `action-pill btn-insights ${
      insightsLoading ? 'is-expanded' : ''
    }`;
    insBtn.disabled = insightsLoading;

    const insLabelText = insightsLoading
      ? t(locale, 'pdpInsightsLoading')
      : t(locale, 'pdpInsightsBtn');
    insBtn.title = insLabelText;

    const insIcon = insightsLoading
      ? svgEl(['M21 12a9 9 0 1 1-6.219-8.56'], 'spin')
      : svgEl(['M12 20V10', 'M18 20V4', 'M6 20v-4', 'M3 3h18']);

    const insLbl = document.createElement('span');
    insLbl.className = 'pill-label';
    insLbl.textContent = insLabelText;
    insBtn.append(insIcon, insLbl);
    insBtn.addEventListener('click', () => void loadInsightsIfNeeded(true));
    dock.appendChild(insBtn);
  }

  // ---------- 3. Inline "Mua ngay" CTA Buttons (Userscript 2 + Mua Thong Minh) ----------

  function renderInlineCtaButtons(): void {
    if (!isPdp) return;
    const muaNgay = findMuaNgayButton();
    if (!muaNgay || !muaNgay.parentNode) return;

    ensureInlineCtaCss();

    let wrap = document.getElementById(INLINE_CTA_WRAP_ID);
    if (!wrap) {
      wrap = document.createElement('span');
      wrap.id = INLINE_CTA_WRAP_ID;
      muaNgay.parentNode.insertBefore(wrap, muaNgay.nextSibling);
    } else if (wrap.previousSibling !== muaNgay) {
      muaNgay.parentNode.insertBefore(wrap, muaNgay.nextSibling);
    }

    wrap.textContent = '';

    // Button A: Review Stats (Userscript 2 parity)
    const revBtn = document.createElement('button');
    revBtn.type = 'button';
    revBtn.className = 'ss-inline-btn ss-btn-reviews';
    revBtn.disabled = reviewScanning;

    if (reviewScanning) {
      revBtn.appendChild(svgEl(['M21 12a9 9 0 1 1-6.219-8.56'], 'ss-spin'));
      const txt = document.createElement('span');
      txt.textContent =
        reviewPct > 0
          ? `${t(locale, 'pdpReviewScanning')} ${reviewPct}%`
          : `${t(locale, 'pdpReviewScanning')} (${reviewFetched})`;
      revBtn.appendChild(txt);
    } else {
      revBtn.appendChild(svgEl(['M3 3v18h18', 'M18 17V9', 'M13 17V5', 'M8 17v-3']));
      const txt = document.createElement('span');
      txt.textContent = t(locale, 'pdpReviewStatsBtn');
      revBtn.appendChild(txt);
    }
    revBtn.addEventListener('click', () => void handleReviewStats(true));

    wrap.appendChild(revBtn);
  }

  // ---------- 4. Inline 3-Tab Analytics Section below Product Briefing ----------

  function renderInlineSection(): void {
    inlineRoot.dataset.theme = theme;
    if (!isPdp) {
      if (inlineHost.isConnected) inlineHost.remove();
      return;
    }

    const muaNgay = findMuaNgayButton();
    const anchor = findInlineSectionAnchor(muaNgay);
    if (!anchor || !anchor.parentNode) return;

    if (!inlineHost.isConnected) {
      anchor.parentNode.insertBefore(inlineHost, anchor.nextSibling);
    }

    inlineRoot.textContent = '';
    const topStrip = buildTopAffiliateStrip();
    if (topStrip) {
      inlineRoot.appendChild(topStrip);
    }
    const panel = document.createElement('div');
    panel.className = 'inline-panel';

    // Header
    const header = document.createElement('div');
    header.className = 'inline-header';
    const brand = document.createElement('div');
    brand.className = 'inline-brand';
    const dot = document.createElement('span');
    dot.className = 'inline-brand-dot';
    const title = document.createElement('span');
    title.textContent = t(locale, 'pdpInlineSectionTitle');
    brand.append(dot, title);

    if (insightsData?.ok) {
      const verdictPill = document.createElement('span');
      verdictPill.className = `pill-chip tone-${insightsData.deal.verdictTone}`;
      verdictPill.textContent = t(
        locale,
        insightsData.deal.verdictKey,
        Math.abs(Math.round(insightsData.deal.pctVsAvg))
      );
      brand.appendChild(verdictPill);
    }

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'compare-btn';
    toggleBtn.textContent = inlineCollapsed
      ? t(locale, 'pdpInlineExpand')
      : t(locale, 'pdpInlineCollapse');
    toggleBtn.addEventListener('click', () => {
      inlineCollapsed = !inlineCollapsed;
      renderInlineSection();
    });

    header.append(brand, toggleBtn);
    panel.appendChild(header);

    if (inlineCollapsed) {
      inlineRoot.appendChild(panel);
      return;
    }

    // Tabs bar
    const tabsBar = document.createElement('div');
    tabsBar.className = 'inline-tabs';
    const offerCount = compareData ? compareData.offers.length : 0;

    const tabs: Array<{ id: InlineTabId; label: string }> = [
      { id: 'overview', label: t(locale, 'pdpInlineTabOverview') },
      {
        id: 'compare',
        label: t(locale, 'pdpInlineTabCompare', String(offerCount)),
      },
      { id: 'reviews', label: t(locale, 'pdpInlineTabReviews') },
    ];
    for (const tb of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `inline-tab ${inlineTab === tb.id ? 'active' : ''}`;
      btn.textContent = tb.label;
      btn.addEventListener('click', () => {
        inlineTab = tb.id;
        renderInlineSection();
        if (tb.id === 'compare' && !compareData && !compareLoading && insightsData?.ok) {
          void handleFindBetterPrices();
        }
      });
      tabsBar.appendChild(btn);
    }
    panel.appendChild(tabsBar);

    const body = document.createElement('div');
    body.className = 'inline-body';

    if (inlineTab === 'overview') {
      if (insightsLoading && !insightsData) {
        const loadingNote = document.createElement('div');
        loadingNote.className = 'meta-note';
        loadingNote.style.marginBottom = '0';
        loadingNote.textContent = t(locale, 'pdpInlineAutoLoading');
        body.appendChild(loadingNote);
      } else if (!insightsData || !insightsData.ok) {
        const errBox = document.createElement('div');
        errBox.className = 'tone-box tone-danger';
        errBox.textContent = insightsData?.error || t(locale, 'errorNotFound');
        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'compare-btn';
        retryBtn.textContent = t(locale, 'pdpInsightsBtn');
        retryBtn.addEventListener('click', () => {
          insightsData = null;
          void loadInsightsIfNeeded(false, true, false);
        });
        body.append(errBox, retryBtn);
      } else {
        const grid = document.createElement('div');
        grid.className = 'inline-overview-grid';
        grid.appendChild(buildDealCard(insightsData));
        const shopCard = buildShopTrustCard(insightsData);
        if (shopCard) {
          grid.appendChild(shopCard);
        }
        body.appendChild(grid);
      }
    } else if (inlineTab === 'compare') {
      if (!insightsData || !insightsData.ok) {
        const note = document.createElement('div');
        note.className = 'meta-note';
        note.textContent = insightsLoading
          ? t(locale, 'pdpInlineAutoLoading')
          : t(locale, 'errorNotFound');
        body.appendChild(note);
      } else {
        body.appendChild(buildCompareCard(insightsData));
      }
    } else {
      const scanBar = document.createElement('div');
      scanBar.className = 'compare-actions';
      scanBar.style.marginTop = '0';
      scanBar.style.marginBottom = '10px';

      const scanBtn = document.createElement('button');
      scanBtn.type = 'button';
      scanBtn.className = 'compare-btn teal';
      scanBtn.disabled = reviewScanning;
      scanBtn.textContent = reviewScanning
        ? reviewPct > 0
          ? `${t(locale, 'pdpReviewScanning')} ${reviewPct}%`
          : `${t(locale, 'pdpReviewScanning')} (${reviewFetched})`
        : t(locale, 'pdpReviewStatsBtn');
      scanBtn.addEventListener('click', () => void handleReviewStats(false));
      scanBar.appendChild(scanBtn);

      if (reviewScanResult) {
        const csvRevBtn = document.createElement('button');
        csvRevBtn.type = 'button';
        csvRevBtn.className = 'compare-btn';
        csvRevBtn.textContent = t(locale, 'reviewExportCsv');
        csvRevBtn.addEventListener('click', () => {
          if (reviewScanResult) {
            exportReviewsCSV(reviewScanResult.reviews, reviewScanResult.itemId, locale);
          }
        });

        const csvVarBtn = document.createElement('button');
        csvVarBtn.type = 'button';
        csvVarBtn.className = 'compare-btn';
        csvVarBtn.disabled = reviewScanResult.variantStats.length === 0;
        csvVarBtn.textContent = t(locale, 'reviewExportVariantsCsv');
        csvVarBtn.addEventListener('click', () => {
          if (reviewScanResult) {
            exportVariantStatsCSV(
              reviewScanResult.variantStats,
              reviewScanResult.itemId,
              locale
            );
          }
        });

        scanBar.append(csvRevBtn, csvVarBtn);
      }

      body.appendChild(scanBar);
      if (reviewScanResult) {
        body.appendChild(buildReviewTableBlock(reviewScanResult));
      } else {
        const hint = document.createElement('div');
        hint.className = 'meta-note';
        hint.style.marginBottom = '0';
        hint.textContent = t(locale, 'pdpReviewClickHint');
        body.appendChild(hint);
      }
    }

    panel.appendChild(body);
    inlineRoot.appendChild(panel);
  }

  let activePort: chrome.runtime.Port | null = null;

  function handleRuntimeEvent(ev: RuntimeEvent): void {
    const parsed = parseProductUrl(location.href);
    if (ev.kind === 'reviewScan/progress') {
      if (!reviewScanning) return;
      reviewFetched = ev.progress.fetched;
      reviewTargetTotal = ev.progress.total;
      const maxCap = PDP_MAX_REVIEW_PAGES * 50;
      const denom =
        reviewScanMode === 'pro_audit'
          ? ev.progress.total
          : ev.progress.total > 0
          ? Math.min(ev.progress.total, maxCap)
          : maxCap;
      reviewPct =
        denom > 0
          ? Math.min(100, Math.round((ev.progress.fetched / denom) * 100))
          : 0;
      renderDock();
      renderInlineCtaButtons();
      if (
        inlineTab === 'reviews' ||
        (inlineTab === 'overview' && stayOnOverviewScan)
      ) {
        renderInlineSection();
      }
    } else if (ev.kind === 'reviewScan/result') {
      const wasScanning = reviewScanning;
      const prevMode = reviewScanMode;
      const wasStayOverview = stayOnOverviewScan;
      reviewScanning = false;
      stayOnOverviewScan = false;
      if (parsed && ev.result.itemId === parsed.itemId) {
        reviewScanResult = ev.result;
        const top = ev.result.variantStats[0];
        if (top && autoSelectTop) {
          if (selectShopeeVariantOnPage(top.variant)) {
            autoSelectedName = top.variant;
          }
        }
        if (
          wasScanning &&
          prevMode !== 'pro_audit' &&
          !wasStayOverview &&
          inlineTab !== 'reviews'
        ) {
          insightsModalOpen = false;
          reviewModalOpen = true;
        }
      }
      updateAllViews();
    }
  }

  function ensureEventPort(): void {
    if (activePort) return;
    try {
      const port = chrome.runtime.connect({ name: PORTS.EVENTS });
      activePort = port;
      port.onMessage.addListener((ev: RuntimeEvent) => {
        handleRuntimeEvent(ev);
      });
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (activePort === port) activePort = null;
      });
    } catch {
      activePort = null;
    }
  }

  ensureEventPort();

  window.addEventListener('pagehide', () => {
    try {
      activePort?.disconnect();
    } catch {
      // ignore
    }
    activePort = null;
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) ensureEventPort();
  });

  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && typeof msg === 'object' && '__shopeeEvent' in msg) {
        handleRuntimeEvent((msg as { __shopeeEvent: RuntimeEvent }).__shopeeEvent);
      }
      return false;
    });
  } catch {
    // ignore
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (reviewModalOpen || insightsModalOpen)) {
      closeAllModals();
    }
  });

  // Debounced DOM observer for lazy-rendered Shopee PDP CTA & SPA transitions
  let domSyncTimer: number | null = null;
  const domObserver = new MutationObserver(() => {
    if (!isPdp) {
      if (parseProductUrl(location.href) !== null) {
        void refreshWatchStatus();
      }
      return;
    }
    if (domSyncTimer !== null) return;
    domSyncTimer = window.setTimeout(() => {
      domSyncTimer = null;
      if (!isPdp) return;
      if (!document.getElementById(INLINE_CTA_WRAP_ID)) {
        renderInlineCtaButtons();
      }
      if (!inlineHost.isConnected) {
        renderInlineSection();
      }
      if (
        findMuaNgayButton() &&
        insightsRetryKey !== currentProductKey &&
        !insightsLoading &&
        (!insightsData || !insightsData.ok || insightsData.partialFromDom)
      ) {
        insightsRetryKey = currentProductKey;
        window.setTimeout(() => {
          void loadInsightsIfNeeded(false, true, true);
        }, 900);
      }
    }, 320);
  });
  if (document.body) {
    domObserver.observe(document.body, { childList: true, subtree: true });
  }

  // Track SPA route transitions cleanly with Proxy to preserve native prototypes
  const origPush = history.pushState;
  const origReplace = history.replaceState;
  history.pushState = new Proxy(origPush, {
    apply(target, thisArg, argArray) {
      const out = Reflect.apply(target, thisArg, argArray);
      window.dispatchEvent(new Event('shopee-statics-nav'));
      return out;
    },
  });
  history.replaceState = new Proxy(origReplace, {
    apply(target, thisArg, argArray) {
      const out = Reflect.apply(target, thisArg, argArray);
      window.dispatchEvent(new Event('shopee-statics-nav'));
      return out;
    },
  });

  window.addEventListener('popstate', () => void refreshWatchStatus());
  window.addEventListener('shopee-statics-nav', () => void refreshWatchStatus());
  window.addEventListener('shopee-statics-net-captured', (ev) => {
    const kind = (ev as CustomEvent<{ kind?: string }>).detail?.kind;
    if (kind && kind !== 'pdp' && kind !== 'shop') return;
    if (!isPdp || insightsLoading) return;
    if (!insightsData || !insightsData.ok || insightsData.partialFromDom || !insightsData.shopTrust) {
      void loadInsightsIfNeeded(false, true, true);
    }
  });

  watchSetting('locale', (v) => {
    locale = v ?? detectDefaultLocale();
    updateAllViews();
  });
  watchSetting('theme', (v) => {
    theme = v;
    updateAllViews();
  });
  watchSetting('pdpAutoSelectTopVariant', (v) => {
    autoSelectTop = v;
  });
  watchSetting('affiliateEnabled', (v) => {
    affiliateEnabled = v;
    if (!v) pdpAutoOffers = [];
    updateAllViews();
  });
  watchSetting('affiliateConsentAccepted', (v) => {
    affiliateConsentAccepted = v;
    if (v && insightsData?.ok) {
      void loadPdpAutoRecommendations(insightsData, currentProductKey);
    } else if (!v) {
      pdpAutoOffers = [];
    }
    updateAllViews();
  });
  watchSetting('affiliateAutoPdpEnabled', (v) => {
    affiliateAutoPdpEnabled = v;
    if (v && insightsData?.ok) {
      void loadPdpAutoRecommendations(insightsData, currentProductKey);
    }
    updateAllViews();
  });

  await refreshWatchStatus();
}

void mountPdpDock();

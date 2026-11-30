import { PORTS } from '../shared/constants';
import {
  calcDiscountPercent,
  formatRawVnd,
  parseProductUrl,
} from '../shared/format';
import { t } from '../shared/i18n';
import { sendMessage } from '../shared/messaging';
import {
  detectDefaultLocale,
  getSettings,
  watchSetting,
} from '../shared/storage';
import type {
  GridBadgesData,
  Locale,
  RuntimeEvent,
  ThemeMode,
} from '../shared/types';

const STYLE_ID = 'shopee-statics-grid-badges-style';
const WRAP_CLASS = 'shopee-statics-grid-badge-wrap';
const BADGED_ATTR = 'data-shopee-statics-badged';

const GRID_CSS = `
.${WRAP_CLASS} {
  position: absolute;
  top: 6px;
  left: 6px;
  z-index: 12;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  pointer-events: none;
  max-width: calc(100% - 12px);
}
.${WRAP_CLASS} .ss-grid-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 10px;
  font-weight: 700;
  line-height: 1.35;
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
  color: #ffffff;
}
.${WRAP_CLASS} .ss-bought {
  background: rgba(21, 128, 61, 0.94);
}
.${WRAP_CLASS} .ss-watched {
  background: rgba(37, 99, 235, 0.94);
}
.${WRAP_CLASS} .ss-drop {
  background: rgba(234, 88, 12, 0.95);
}
.${WRAP_CLASS} .ss-fake {
  background: rgba(185, 28, 28, 0.94);
}
.${WRAP_CLASS} .ss-high {
  background: rgba(180, 83, 9, 0.94);
}
.${WRAP_CLASS} .ss-ads {
  background: rgba(109, 40, 217, 0.94);
}
.${WRAP_CLASS} .ss-monthly {
  background: rgba(2, 132, 199, 0.94);
}
.${WRAP_CLASS} .ss-voucher {
  background: rgba(180, 83, 9, 0.94);
}
`;

function isExcludedPath(): boolean {
  const path = location.pathname;
  return (
    path.startsWith('/user/') ||
    path.startsWith('/cart') ||
    path.startsWith('/checkout')
  );
}

function ensureStyleInjected(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = GRID_CSS;
  (document.head ?? document.documentElement).appendChild(style);
}

function clearAllBadges(): void {
  for (const el of Array.from(document.querySelectorAll(`.${WRAP_CLASS}`))) {
    el.remove();
  }
  for (const a of Array.from(document.querySelectorAll(`[${BADGED_ATTR}]`))) {
    a.removeAttribute(BADGED_ATTR);
  }
}

function resolveBadgeHost(anchor: HTMLAnchorElement, img: HTMLImageElement): HTMLElement {
  const anchorStyle = getComputedStyle(anchor);
  if (anchorStyle.display !== 'contents') {
    if (anchorStyle.position === 'static') {
      anchor.style.position = 'relative';
    }
    if (anchorStyle.display === 'inline') {
      anchor.style.display = 'block';
    }
    return anchor;
  }

  let cursor: HTMLElement | null = img.parentElement;
  while (cursor && cursor !== anchor) {
    const cs = getComputedStyle(cursor);
    if (cs.display !== 'contents') {
      if (cs.position === 'static') {
        cursor.style.position = 'relative';
      }
      return cursor;
    }
    cursor = cursor.parentElement;
  }
  return anchor;
}

async function mountGridBadges(): Promise<void> {
  if (window !== window.top) return;

  const initial = await getSettings([
    'gridBadgesEnabled',
    'locale',
    'theme',
  ]);
  let enabled: boolean = initial.gridBadgesEnabled ?? true;
  let locale: Locale = initial.locale ?? detectDefaultLocale();
  let theme: ThemeMode = initial.theme;
  let badgesData: GridBadgesData = {
    purchasedByItemId: {},
    watchedByItemId: {},
    dealByItemId: {},
  };
  let dataVersion = 0;

  async function refreshData(): Promise<void> {
    if (!enabled) return;
    try {
      const next = await sendMessage('getGridBadgesData', undefined);
      badgesData = next;
      dataVersion++;
      scheduleStamp(50);
    } catch {
      // Extension context may be reloading
    }
  }

  function buildSignature(itemIdKey: string): string {
    const p = badgesData.purchasedByItemId[itemIdKey];
    const w = badgesData.watchedByItemId[itemIdKey];
    const d = badgesData.dealByItemId?.[itemIdKey];
    if (!p && !w && !d) return '';
    return `${dataVersion}:${locale}:${p ? p.count : 0}:${
      w ? `${w.basePrice}_${w.lastCheckedPrice}_${w.targetPrice ?? ''}` : ''
    }:${d ? `${d.verdictKey}_${Math.round(d.pctVsAvg)}` : ''}`;
  }

  function stampCards(): void {
    if (!enabled || isExcludedPath()) return;

    const hasAnyData =
      Object.keys(badgesData.purchasedByItemId).length > 0 ||
      Object.keys(badgesData.watchedByItemId).length > 0 ||
      Object.keys(badgesData.dealByItemId ?? {}).length > 0;
    if (!hasAnyData) return;

    ensureStyleInjected();

    const anchors = document.querySelectorAll<HTMLAnchorElement>(
      'a[href*="-i."], a[href*="/product/"]'
    );

    for (const anchor of Array.from(anchors)) {
      if (
        anchor.closest(
          '#shopee-statics-pdp-host, #shopee-statics-inline-pdp-host, #shopee-statics-widget-host'
        )
      ) {
        continue;
      }

      const parsed = parseProductUrl(anchor.href);
      if (!parsed) continue;

      const itemKey = String(parsed.itemId);
      const bought = badgesData.purchasedByItemId[itemKey];
      const watched = badgesData.watchedByItemId[itemKey];
      const deal = badgesData.dealByItemId?.[itemKey];

      const img = anchor.querySelector('img');
      if (!img) continue;

      if (!bought && !watched && !deal) {
        if (anchor.hasAttribute(BADGED_ATTR)) {
          anchor.removeAttribute(BADGED_ATTR);
          const hostEl = resolveBadgeHost(anchor, img);
          hostEl.querySelector(`:scope > .${WRAP_CLASS}`)?.remove();
        }
        continue;
      }

      const imgRect = img.getBoundingClientRect();
      const boxRect =
        imgRect.width >= 70 && imgRect.height >= 70
          ? imgRect
          : anchor.getBoundingClientRect();
      if (boxRect.width < 70 || boxRect.height < 70) {
        continue;
      }

      const sig = buildSignature(itemKey);
      if (anchor.getAttribute(BADGED_ATTR) === sig) {
        continue;
      }

      try {
        const hostEl = resolveBadgeHost(anchor, img);
        hostEl.querySelector(`:scope > .${WRAP_CLASS}`)?.remove();

        const wrap = document.createElement('div');
        wrap.className = WRAP_CLASS;

        if (bought) {
          const pill = document.createElement('span');
          pill.className = 'ss-grid-pill ss-bought';
          pill.textContent = `✓ ${t(locale, 'gridBoughtBadge', bought.count)}`;
          wrap.appendChild(pill);
        }

        if (watched) {
          const current = watched.lastCheckedPrice ?? watched.basePrice;
          const pctDrop = calcDiscountPercent(watched.basePrice, current);
          const targetReached =
            typeof watched.targetPrice === 'number' &&
            watched.targetPrice > 0 &&
            current <= watched.targetPrice;

          const pill = document.createElement('span');
          if (pctDrop || targetReached) {
            pill.className = 'ss-grid-pill ss-drop';
            const badgeArg = pctDrop || formatRawVnd(current, locale);
            pill.textContent = `📉 ${t(locale, 'gridDropBadge', badgeArg)}`;
          } else {
            pill.className = 'ss-grid-pill ss-watched';
            pill.textContent = `👁 ${t(locale, 'gridWatchedBadge')}`;
          }
          wrap.appendChild(pill);
        }

        if (deal) {
          const pct = Math.abs(Math.round(deal.pctVsAvg));
          if (deal.verdictKey === 'dealBest') {
            const pill = document.createElement('span');
            pill.className = 'ss-grid-pill ss-bought';
            pill.textContent = `🏆 ${t(locale, 'gridDealBest')}`;
            wrap.appendChild(pill);
          } else if (deal.verdictKey === 'dealGood') {
            const pill = document.createElement('span');
            pill.className = 'ss-grid-pill ss-bought';
            pill.textContent = `👍 ${t(locale, 'gridDealGood', pct)}`;
            wrap.appendChild(pill);
          } else if (deal.verdictKey === 'dealFakeWarning') {
            const pill = document.createElement('span');
            pill.className = 'ss-grid-pill ss-fake';
            pill.textContent = `⚠ ${t(locale, 'gridDealFake')}`;
            wrap.appendChild(pill);
          } else if (deal.verdictKey === 'dealHigh') {
            const pill = document.createElement('span');
            pill.className = 'ss-grid-pill ss-high';
            pill.textContent = `📈 ${t(locale, 'gridDealHigh', pct)}`;
            wrap.appendChild(pill);
          }
        }

        if (wrap.childElementCount > 0) {
          hostEl.appendChild(wrap);
          anchor.setAttribute(BADGED_ATTR, sig);
        }
      } catch {
        // Ignore transient DOM mutation issues during React updates
      }
    }
  }

  let debounceTimer: number | null = null;
  function scheduleStamp(delayMs = 260): void {
    if (!enabled) return;
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      stampCards();
    }, delayMs);
  }

  function handleRouteChange(): void {
    scheduleStamp(260);
  }

  const observer = new MutationObserver(() => {
    handleRouteChange();
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  window.addEventListener('popstate', handleRouteChange);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && enabled) {
      void refreshData();
    }
  });

  let badgesPort: chrome.runtime.Port | null = null;
  function connectBadgesPort(): void {
    if (badgesPort) return;
    try {
      const port = chrome.runtime.connect({ name: PORTS.EVENTS });
      badgesPort = port;
      port.onMessage.addListener((ev: RuntimeEvent) => {
        if (
          (ev.kind === 'scan/result' && ev.result.phase === 'done') ||
          ev.kind === 'priceDrop'
        ) {
          void refreshData();
        }
      });
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (badgesPort === port) badgesPort = null;
      });
    } catch {
      badgesPort = null;
    }
  }
  connectBadgesPort();

  window.addEventListener('pagehide', () => {
    try {
      badgesPort?.disconnect();
    } catch {
      // ignore
    }
    badgesPort = null;
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) connectBadgesPort();
  });

  watchSetting('gridBadgesEnabled', (next) => {
    enabled = next ?? true;
    if (!enabled) {
      clearAllBadges();
    } else {
      void refreshData();
    }
  });

  watchSetting('locale', (next) => {
    locale = next ?? detectDefaultLocale();
    if (enabled) {
      scheduleStamp(60);
    }
  });

  watchSetting('theme', (next: ThemeMode) => {
    theme = next;
    if (enabled) {
      scheduleStamp(60);
    }
  });

  if (enabled) {
    await refreshData();
  }
}

void mountGridBadges();

import { isAllowedAffiliateUrl } from '../shared/affiliate-config';
import { PORTS } from '../shared/constants';
import {
  formatRawVnd,
  formatRelativeTime,
  formatVnd,
  parseProductUrl,
  shopeeImageUrl,
  shopeeProductUrl,
} from '../shared/format';
import { t } from '../shared/i18n';
import { sendMessage } from '../shared/messaging';
import {
  detectDefaultLocale,
  getSettings,
  setSetting,
  watchSetting,
} from '../shared/storage';
import type {
  BetterPriceOffer,
  Locale,
  RuntimeEvent,
  ThemeMode,
} from '../shared/types';

const WIDGET_HOST_ID = 'shopee-statics-widget-host';

const WIDGET_CSS = `
:host {
  all: initial;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 13px;
  line-height: 1.4;
}
.root {
  --primary: #ee4d2d;
  --primary-hover: #d6381a;
  --bg: #ffffff;
  --bg-soft: #f8fafc;
  --border: #e2e8f0;
  --text: #0f172a;
  --muted: #64748b;
  --success: #16a34a;
  --warning: #d97706;
  --danger: #dc2626;
  --skeleton: #e2e8f0;
  position: fixed;
  z-index: 2147483640;
  user-select: none;
  color: var(--text);
}
.root[data-theme="dark"] {
  --primary: #ff6347;
  --primary-hover: #e85237;
  --bg: #111827;
  --bg-soft: #1e293b;
  --border: #334155;
  --text: #f1f5f9;
  --muted: #94a3b8;
  --success: #22c55e;
  --warning: #f59e0b;
  --danger: #ef4444;
  --skeleton: #334155;
}
.pill {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  border-radius: 999px;
  background: var(--bg);
  border: 1px solid var(--border);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.16);
  cursor: pointer;
  white-space: nowrap;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.pill:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.22);
}
.pill-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  background: var(--primary);
  color: #fff;
}
.pill-amount {
  font-weight: 700;
  color: var(--primary);
  font-size: 13px;
}
.pill-pct {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
}
.pill-pct.exceeded {
  color: var(--danger);
}
.card {
  width: 248px;
  border-radius: 12px;
  background: var(--bg);
  border: 1px solid var(--border);
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.2);
  overflow: hidden;
}
.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 12px;
  background: linear-gradient(135deg, #9a240e, #ee4d2d);
  color: #fff;
  cursor: grab;
}
.card-header:active {
  cursor: grabbing;
}
.card-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
}
.card-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
.hdr-btn {
  border: none;
  background: transparent;
  color: rgba(255, 255, 255, 0.85);
  cursor: pointer;
  font-size: 14px;
  line-height: 1;
  padding: 2px 5px;
  border-radius: 4px;
}
.hdr-btn:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.18);
}
.card-body {
  padding: 12px;
}
.spend-val {
  text-align: center;
  font-size: 19px;
  font-weight: 800;
  color: var(--primary);
  margin-bottom: 8px;
}
.budget-bar {
  height: 6px;
  border-radius: 999px;
  background: var(--skeleton);
  overflow: hidden;
  margin-bottom: 4px;
}
.budget-fill {
  height: 100%;
  background: var(--success);
  border-radius: 999px;
  transition: width 0.3s ease;
}
.budget-fill.warning { background: var(--warning); }
.budget-fill.exceeded { background: var(--danger); }
.budget-info {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: var(--muted);
  margin-bottom: 8px;
}
.budget-info .exceeded {
  color: var(--danger);
  font-weight: 700;
}
.updated {
  text-align: center;
  font-size: 10px;
  color: var(--muted);
  margin-bottom: 8px;
}
.sync-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg-soft);
  color: var(--text);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.sync-btn:hover:not(:disabled) {
  border-color: var(--primary);
  color: var(--primary);
}
.sync-btn:disabled {
  opacity: 0.6;
  cursor: default;
}
.footer {
  text-align: center;
  font-size: 10px;
  font-weight: 600;
  color: var(--muted);
  padding: 6px 10px;
  border-top: 1px solid var(--border);
  background: var(--bg-soft);
}
.aff-spot {
  width: 248px;
  border-radius: 12px;
  background: var(--bg);
  border: 1.5px solid rgba(238, 77, 45, 0.65);
  box-shadow: 0 10px 28px rgba(238, 77, 45, 0.22);
  overflow: hidden;
  margin-bottom: 10px;
  position: relative;
  animation: ss-spot-glow 2.6s ease-in-out infinite;
}
@keyframes ss-spot-glow {
  0%, 100% { box-shadow: 0 8px 24px rgba(238, 77, 45, 0.2); }
  50% { box-shadow: 0 10px 30px rgba(245, 158, 11, 0.34); }
}
.aff-spot-hdr {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 10px;
  background: linear-gradient(135deg, #ee4d2d, #f59e0b);
  color: #ffffff;
  font-size: 11.5px;
  font-weight: 700;
}
.aff-spot-close {
  border: none;
  background: rgba(255, 255, 255, 0.22);
  color: #ffffff;
  width: 19px;
  height: 19px;
  border-radius: 5px;
  cursor: pointer;
  font-size: 12px;
  line-height: 1;
}
.aff-spot-body {
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.aff-spot-top {
  display: flex;
  gap: 8px;
  align-items: flex-start;
}
.aff-spot-img {
  width: 48px;
  height: 48px;
  border-radius: 7px;
  object-fit: cover;
  flex-shrink: 0;
  background: var(--bg-soft);
}
.aff-spot-name {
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
.aff-spot-name:hover {
  color: var(--primary);
}
.aff-spot-badges {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.aff-spot-pill {
  display: inline-block;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  background: rgba(245, 158, 11, 0.16);
  color: var(--warning);
}
.aff-spot-save {
  display: inline-block;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  background: rgba(22, 163, 74, 0.14);
  color: var(--success);
}
.aff-spot-cta {
  width: 100%;
  border: none;
  border-radius: 8px;
  padding: 7px 10px;
  font-size: 12px;
  font-weight: 700;
  color: #ffffff;
  background: linear-gradient(135deg, #ee4d2d, #f97316);
  cursor: pointer;
  transition: transform 0.15s ease, opacity 0.15s ease;
}
.aff-spot-cta:hover {
  transform: translateY(-1px);
  opacity: 0.95;
}
.aff-spot-cta:disabled {
  opacity: 0.65;
  cursor: wait;
}
.aff-spot-note {
  font-size: 10px;
  color: var(--muted);
  font-style: italic;
  text-align: center;
}
`;

function createWalletSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '13');
  svg.setAttribute('height', '13');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  const p1 = document.createElementNS(ns, 'path');
  p1.setAttribute('d', 'M21 12V7H5a2 2 0 0 1 0-4h14v4');
  const p2 = document.createElementNS(ns, 'path');
  p2.setAttribute('d', 'M3 5v14a2 2 0 0 0 2 2h16v-5');
  const p3 = document.createElementNS(ns, 'path');
  p3.setAttribute('d', 'M18 12a2 2 0 0 0 0 4h4v-4Z');
  svg.append(p1, p2, p3);
  return svg;
}

async function mountWidget(): Promise<void> {
  if (window !== window.top) return;
  if (document.getElementById(WIDGET_HOST_ID)) return;

  const initial = await getSettings([
    'widgetEnabled',
    'widgetCollapsed',
    'widgetPosition',
    'locale',
    'theme',
    'affiliateEnabled',
    'affiliateConsentAccepted',
    'affiliateAutoPdpEnabled',
  ]);
  if (!initial.widgetEnabled) return;

  let enabled: boolean = initial.widgetEnabled;
  let collapsed = initial.widgetCollapsed;
  let pos = initial.widgetPosition;
  let locale: Locale = initial.locale ?? detectDefaultLocale();
  let theme: ThemeMode = initial.theme;
  let affiliateEnabled = initial.affiliateEnabled;
  let affiliateConsentAccepted = initial.affiliateConsentAccepted;
  let affiliateAutoPdpEnabled = initial.affiliateAutoPdpEnabled;
  let dismissed = false;
  let monthlySpend = 0;
  let budget: number | null = null;
  let scannedAt: number | null = null;
  let hasData = false;
  let scanning = false;
  let spotOffer: BetterPriceOffer | null = null;
  let spotProductKey = '';
  let spotDismissed = false;
  let spotOpening = false;

  const host = document.createElement('div');
  host.id = WIDGET_HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = WIDGET_CSS;
  shadow.appendChild(styleEl);

  const root = document.createElement('div');
  root.className = 'root';
  root.dataset.theme = theme;
  shadow.appendChild(root);

  (document.body ?? document.documentElement).appendChild(host);

  let dragging = false;
  let startX = 0;
  let startY = 0;
  let originX = 0;
  let originY = 0;

  function applyPosition(): void {
    if (pos) {
      root.style.left = `${pos.x}px`;
      root.style.top = `${pos.y}px`;
      root.style.right = 'auto';
      root.style.bottom = 'auto';
    } else {
      root.style.left = '20px';
      root.style.bottom = '20px';
      root.style.top = 'auto';
      root.style.right = 'auto';
    }
  }

  function onPointerDown(e: PointerEvent): void {
    const target = e.target as HTMLElement | null;
    if (target?.closest('.hdr-btn') || target?.closest('.sync-btn')) return;
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    const rect = root.getBoundingClientRect();
    originX = rect.left;
    originY = rect.top;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  function onPointerMove(e: PointerEvent): void {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    pos = {
      x: Math.max(8, Math.min(window.innerWidth - 70, originX + dx)),
      y: Math.max(8, Math.min(window.innerHeight - 44, originY + dy)),
    };
    applyPosition();
  }

  function onPointerUp(e: PointerEvent): void {
    if (!dragging) return;
    dragging = false;
    const moved =
      Math.abs(e.clientX - startX) > 3 || Math.abs(e.clientY - startY) > 3;
    if (moved && pos) {
      void setSetting('widgetPosition', pos);
    } else if (collapsed) {
      collapsed = false;
      void setSetting('widgetCollapsed', false);
      render();
    }
  }

  function render(): void {
    root.dataset.theme = theme;
    applyPosition();
    root.textContent = '';

    if (!enabled || dismissed) {
      host.style.display = 'none';
      return;
    }
    host.style.display = 'block';

    if (
      spotOffer &&
      !spotDismissed &&
      affiliateEnabled &&
      affiliateConsentAccepted &&
      affiliateAutoPdpEnabled
    ) {
      const spot = document.createElement('div');
      spot.className = 'aff-spot';

      const hdr = document.createElement('div');
      hdr.className = 'aff-spot-hdr';
      const hTitle = document.createElement('span');
      hTitle.textContent = `🔥 ${t(locale, 'affBadgeLabel')} nổi bật`;
      if (locale === 'en') hTitle.textContent = `🔥 ${t(locale, 'affBadgeLabel')}`;
      const closeSpot = document.createElement('button');
      closeSpot.type = 'button';
      closeSpot.className = 'aff-spot-close';
      closeSpot.textContent = '×';
      closeSpot.addEventListener('click', () => {
        spotDismissed = true;
        render();
      });
      hdr.append(hTitle, closeSpot);
      spot.appendChild(hdr);

      const sBody = document.createElement('div');
      sBody.className = 'aff-spot-body';

      const top = document.createElement('div');
      top.className = 'aff-spot-top';
      if (spotOffer.image) {
        const img = document.createElement('img');
        img.className = 'aff-spot-img';
        img.src = shopeeImageUrl(spotOffer.image);
        img.alt = spotOffer.name;
        img.loading = 'lazy';
        top.appendChild(img);
      }
      const nLink = document.createElement('a');
      nLink.className = 'aff-spot-name';
      nLink.href =
        spotOffer.productUrl || shopeeProductUrl(spotOffer.shopId, spotOffer.itemId);
      nLink.target = '_blank';
      nLink.rel = 'noopener noreferrer';
      nLink.textContent = spotOffer.name;
      top.appendChild(nLink);
      sBody.appendChild(top);

      const badges = document.createElement('div');
      badges.className = 'aff-spot-badges';
      const pStrong = document.createElement('strong');
      pStrong.style.cssText = 'color:var(--primary);font-size:13px;';
      pStrong.textContent = formatRawVnd(spotOffer.price, locale);
      badges.appendChild(pStrong);

      if (spotOffer.isAffiliate) {
        const pill = document.createElement('span');
        pill.className = 'aff-spot-pill';
        pill.textContent = t(locale, 'affBadgeLabel');
        badges.appendChild(pill);
      }
      if (spotOffer.savingsAmount > 0) {
        const sv = document.createElement('span');
        sv.className = 'aff-spot-save';
        sv.textContent = t(
          locale,
          'compareSaveBadge',
          formatRawVnd(spotOffer.savingsAmount, locale)
        );
        badges.appendChild(sv);
      }
      sBody.appendChild(badges);

      if (
        spotOffer.isAffiliate &&
        spotOffer.affiliateAvailable &&
        spotOffer.offerId &&
        spotOffer.sourceCode
      ) {
        const cta = document.createElement('button');
        cta.type = 'button';
        cta.className = 'aff-spot-cta';
        cta.disabled = spotOpening;
        cta.textContent = spotOpening
          ? t(locale, 'affOpeningOffer')
          : `${t(locale, 'affOpenOfferBtn')} →`;
        cta.addEventListener('click', async () => {
          if (!spotOffer?.offerId || !spotOffer?.sourceCode || spotOpening) return;
          spotOpening = true;
          render();
          try {
            const res = await sendMessage('openAffiliateOffer', {
              offerId: spotOffer.offerId,
              sourceCode: spotOffer.sourceCode,
            });
            if (res.success && res.url && isAllowedAffiliateUrl(res.url)) {
              window.open(res.url, '_blank', 'noopener,noreferrer');
            }
          } finally {
            spotOpening = false;
            render();
          }
        });
        sBody.appendChild(cta);
      }

      spot.appendChild(sBody);
      root.appendChild(spot);
    }

    const pct = budget && budget > 0 ? (monthlySpend / budget) * 100 : 0;
    const exceeded = budget !== null && monthlySpend > budget;
    const warning = budget !== null && pct > 75 && !exceeded;

    if (collapsed) {
      const pill = document.createElement('div');
      pill.className = 'pill';
      pill.setAttribute('role', 'button');
      pill.tabIndex = 0;

      const iconWrap = document.createElement('span');
      iconWrap.className = 'pill-badge';
      iconWrap.appendChild(createWalletSvg());

      const amount = document.createElement('span');
      amount.className = 'pill-amount';
      amount.textContent = hasData
        ? formatVnd(monthlySpend, locale)
        : t(locale, 'appName');

      pill.append(iconWrap, amount);

      if (budget !== null && hasData) {
        const pctSpan = document.createElement('span');
        pctSpan.className = `pill-pct ${exceeded ? 'exceeded' : ''}`;
        pctSpan.textContent = `${Math.round(pct)}%`;
        pill.appendChild(pctSpan);
      }

      pill.addEventListener('pointerdown', onPointerDown);
      pill.addEventListener('pointermove', onPointerMove);
      pill.addEventListener('pointerup', onPointerUp);
      root.appendChild(pill);
      return;
    }

    const card = document.createElement('div');
    card.className = 'card';

    const header = document.createElement('div');
    header.className = 'card-header';
    header.addEventListener('pointerdown', onPointerDown);
    header.addEventListener('pointermove', onPointerMove);
    header.addEventListener('pointerup', onPointerUp);

    const title = document.createElement('span');
    title.className = 'card-title';
    title.appendChild(createWalletSvg());
    const titleTxt = document.createElement('span');
    titleTxt.textContent = t(locale, 'widgetTitle');
    title.appendChild(titleTxt);

    const actions = document.createElement('span');
    actions.className = 'card-actions';

    const collapseBtn = document.createElement('button');
    collapseBtn.className = 'hdr-btn';
    collapseBtn.type = 'button';
    collapseBtn.title = t(locale, 'widgetCollapse');
    collapseBtn.textContent = '−';
    collapseBtn.addEventListener('click', () => {
      collapsed = true;
      void setSetting('widgetCollapsed', true);
      render();
    });

    const closeBtn = document.createElement('button');
    closeBtn.className = 'hdr-btn';
    closeBtn.type = 'button';
    closeBtn.title = t(locale, 'widgetDismiss');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      dismissed = true;
      render();
    });

    actions.append(collapseBtn, closeBtn);
    header.append(title, actions);
    card.appendChild(header);

    const body = document.createElement('div');
    body.className = 'card-body';

    const spendEl = document.createElement('div');
    spendEl.className = 'spend-val';
    spendEl.textContent = hasData ? formatVnd(monthlySpend, locale) : '—';
    body.appendChild(spendEl);

    if (budget !== null && hasData) {
      const bar = document.createElement('div');
      bar.className = 'budget-bar';
      const fill = document.createElement('div');
      fill.className = `budget-fill ${
        exceeded ? 'exceeded' : warning ? 'warning' : ''
      }`;
      fill.style.width = `${Math.min(pct, 100)}%`;
      bar.appendChild(fill);

      const info = document.createElement('div');
      info.className = 'budget-info';
      const spentTxt = document.createElement('span');
      spentTxt.textContent = `${formatVnd(monthlySpend, locale)} / ${formatVnd(
        budget,
        locale
      )}`;
      const remTxt = document.createElement('span');
      if (exceeded) {
        remTxt.className = 'exceeded';
        remTxt.textContent = t(locale, 'budgetExceeded');
      } else {
        remTxt.textContent = t(
          locale,
          'budgetRemaining',
          formatVnd(budget - monthlySpend, locale)
        );
      }
      info.append(spentTxt, remTxt);
      body.append(bar, info);
    }

    const updatedEl = document.createElement('div');
    updatedEl.className = 'updated';
    updatedEl.textContent = scannedAt
      ? `${t(locale, 'widgetUpdated')}: ${formatRelativeTime(scannedAt, locale)}`
      : t(locale, 'widgetNoData');
    body.appendChild(updatedEl);

    const syncBtn = document.createElement('button');
    syncBtn.type = 'button';
    syncBtn.className = 'sync-btn';
    syncBtn.disabled = scanning;
    syncBtn.textContent = scanning
      ? t(locale, 'scanningOrders')
      : t(locale, 'widgetQuickScan');
    syncBtn.addEventListener('click', () => {
      if (scanning) return;
      scanning = true;
      render();
      void sendMessage('startScan', { listTypes: [3] }).catch(() => {
        scanning = false;
        render();
      });
    });
    body.appendChild(syncBtn);

    card.appendChild(body);

    const footer = document.createElement('div');
    footer.className = 'footer';
    footer.textContent = t(locale, 'widgetFooter');
    card.appendChild(footer);

    root.appendChild(card);
  }

  async function refreshData(): Promise<void> {
    try {
      const data = await sendMessage('getWidgetData', undefined);
      monthlySpend = data.monthlySpend;
      budget = data.budget;
      scannedAt = data.scannedAt;
      hasData = data.hasData;
    } catch {
      // ignore
    }
    render();
  }

  async function refreshSpotlightOffer(force = false): Promise<void> {
    const parsed = parseProductUrl(location.href);
    const key = parsed ? `${parsed.shopId}_${parsed.itemId}` : '';
    if (!parsed) {
      spotProductKey = '';
      spotOffer = null;
      spotDismissed = false;
      render();
      return;
    }
    if (!force && key === spotProductKey && spotOffer) return;
    if (key !== spotProductKey) {
      spotProductKey = key;
      spotOffer = null;
      spotDismissed = false;
    }
    if (!affiliateEnabled || !affiliateConsentAccepted || !affiliateAutoPdpEnabled) {
      render();
      return;
    }
    try {
      await new Promise((r) => setTimeout(r, 1500));
      if (spotProductKey !== key) return;
      const ins = await sendMessage('getProductInsights', {
        url: location.href,
        passiveOnly: true,
      });
      if (spotProductKey !== key || !ins.ok) return;
      const cmp = await sendMessage('findBetterPrices', {
        title: ins.title,
        itemId: ins.itemId,
        shopId: ins.shopId,
        currentPrice: ins.currentPrice,
        priceMax: ins.priceMax,
        categoryId: ins.categoryId,
        brand: ins.brand,
        model: ins.model,
        mode: 'compare',
      });
      if (spotProductKey !== key) return;
      const topAff =
        cmp.offers.find((o) => o.isAffiliate && o.affiliateAvailable) ?? null;
      spotOffer = topAff;
      render();
    } catch {
      // ignore
    }
  }

  await refreshData();
  void refreshSpotlightOffer();

  let widgetPort: chrome.runtime.Port | null = null;
  function connectWidgetPort(): void {
    if (widgetPort) return;
    try {
      const port = chrome.runtime.connect({ name: PORTS.EVENTS });
      widgetPort = port;
      port.onMessage.addListener((ev: RuntimeEvent) => {
        if (ev.kind === 'scan/result') {
          scanning = false;
          void refreshData();
        } else if (ev.kind === 'budgetAlert') {
          void refreshData();
        }
      });
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (widgetPort === port) widgetPort = null;
      });
    } catch {
      widgetPort = null;
    }
  }
  connectWidgetPort();
  window.addEventListener('pagehide', () => {
    try {
      widgetPort?.disconnect();
    } catch {
      // ignore
    }
    widgetPort = null;
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) connectWidgetPort();
  });

  watchSetting('widgetEnabled', (v) => {
    enabled = v;
    if (v) dismissed = false;
    render();
  });
  watchSetting('locale', (v) => {
    locale = v ?? detectDefaultLocale();
    render();
  });
  watchSetting('theme', (v) => {
    theme = v;
    render();
  });
  watchSetting('monthlyBudget', (v) => {
    budget = v;
    render();
  });
  watchSetting('affiliateEnabled', (v) => {
    affiliateEnabled = v;
    if (v) void refreshSpotlightOffer(true);
    else render();
  });
  watchSetting('affiliateConsentAccepted', (v) => {
    affiliateConsentAccepted = v;
    if (v) void refreshSpotlightOffer(true);
    else render();
  });
  watchSetting('affiliateAutoPdpEnabled', (v) => {
    affiliateAutoPdpEnabled = v;
    if (v) void refreshSpotlightOffer(true);
    else render();
  });
  window.addEventListener('popstate', () => void refreshSpotlightOffer());
  window.addEventListener('shopee-statics-nav', () => void refreshSpotlightOffer());

  window.setInterval(() => {
    if (scannedAt && enabled && !dismissed && !collapsed) {
      render();
    }
  }, 60_000);
}

void mountWidget();

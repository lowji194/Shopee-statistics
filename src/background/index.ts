import { PORTS } from '../shared/constants';
import { formatVnd, monthKeyFromDate, parseProductUrl } from '../shared/format';
import { t } from '../shared/i18n';
import type { MessagePayloads, RuntimeEnvelope } from '../shared/messaging';
import { buildChatGptNoteUrl } from '../shared/review-analyzer';
import { getCurrentMonthSpend } from '../shared/stats';
import {
  clearOrdersAndCache,
  getAllOrders,
  getPriceHistory,
  getPriceWatch,
  getResolvedLocale,
  getSetting,
  listPriceWatches,
  loadCheckpoint,
  loadPrecomputedStats,
  saveScanResult,
  setSetting,
  updatePriceWatchTarget,
} from '../shared/storage';
import type {
  ConnectionStatus,
  DomProductSnapshot,
  FetchApiRequest,
  Locale,
  ReviewScanOptions,
  RuntimeEvent,
  ScanProgress,
  ScanResult,
  SpendingStats,
} from '../shared/types';
import {
  fetchAffiliateRecommendations,
  getAffiliateConfig,
  openAffiliateOfferLink,
} from './affiliate-service';
import {
  clearAntiCaptchaCooldown,
  getAntiCaptchaState,
} from './anti-captcha';
import {
  abortAllOffscreen,
  checkConnectionStatus,
  clearShopeeAccount,
  fetchApiSmart,
  fetchApiViaOffscreen,
  getApiSamples,
  getUserProfile,
  hasOffscreenDocument,
  inspectShopeeCookies,
  openShopeeLoginTab,
  probeSessionViaOrderApi,
  readShopeeAccount,
  reloadOffscreen,
  setOffscreenCooldownEmitter,
  waitForAccount,
} from './offscreen-manager';
import { startOrderScanJob, type OrderScanController } from './order-scanner';
import {
  addPriceWatchByUrl,
  checkAllPriceWatches,
  handlePriceWatchNotificationClick,
  initPriceWatchAlarms,
  recheckSinglePriceWatch,
  removePriceWatchItem,
  syncPriceWatchAlarm,
} from './price-watch';
import {
  findBetterPrices,
  getGridBadgesData,
  getProductInsights,
} from './product-insights';
import { startReviewScanJob, type ReviewScanController } from './review-scanner';
import { uploadTempNote } from './temp-note';

let lastConnStatus: ConnectionStatus | null = null;
let statusDebounceTimer: number | null = null;
let reloadDebounceTimer: number | null = null;

let activeOrderScan: OrderScanController | null = null;
let lastProgress: ScanProgress | null = null;
let lastResult: ScanResult | null = null;
let activeReviewScan: ReviewScanController | null = null;

const eventPorts = new Set<chrome.runtime.Port>();

function emitEvent(ev: RuntimeEvent): void {
  for (const port of eventPorts) {
    try {
      port.postMessage(ev);
    } catch {
      eventPorts.delete(port);
    }
  }
}

function pushEventToTab(tabId: number | undefined, ev: RuntimeEvent): void {
  if (typeof tabId !== 'number' || tabId < 0) return;
  void chrome.tabs.sendMessage(tabId, { __shopeeEvent: ev }).catch(() => {});
}

function broadcastConnection(status: ConnectionStatus): ConnectionStatus {
  if (
    lastConnStatus &&
    lastConnStatus.connected === status.connected &&
    lastConnStatus.url === status.url
  ) {
    return status;
  }
  lastConnStatus = status;
  emitEvent({ kind: 'connection/status', status });
  return status;
}

async function refreshConnection(): Promise<ConnectionStatus> {
  return broadcastConnection(await checkConnectionStatus());
}

function scheduleStatusRefresh(): void {
  if (statusDebounceTimer !== null) clearTimeout(statusDebounceTimer);
  statusDebounceTimer = setTimeout(() => {
    statusDebounceTimer = null;
    void refreshConnection();
  }, 150) as unknown as number;
}

function scheduleOffscreenReload(): void {
  if (reloadDebounceTimer !== null) clearTimeout(reloadDebounceTimer);
  reloadDebounceTimer = setTimeout(() => {
    reloadDebounceTimer = null;
    void reloadOffscreen()
      .catch(() => {})
      .finally(() => scheduleStatusRefresh());
  }, 500) as unknown as number;
}

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  // Only reload hidden offscreen frame if it is already running; never spawn
  // a new background iframe just because the user logged in on a normal tab.
  if (
    changeInfo.status === 'complete' &&
    tab.url?.startsWith('https://shopee.vn/') &&
    tab.url.includes('is_from_login=true')
  ) {
    void hasOffscreenDocument().then((exists) => {
      if (exists) {
        scheduleOffscreenReload();
      } else {
        scheduleStatusRefresh();
      }
    });
  }
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== PORTS.EVENTS) return;
  eventPorts.add(port);
  try {
    port.postMessage({
      kind: 'scan/state',
      snapshot: {
        active: activeOrderScan !== null,
        progress: lastProgress,
        result: lastResult,
      },
    } satisfies RuntimeEvent);
  } catch {
    eventPorts.delete(port);
  }
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    eventPorts.delete(port);
  });
});

async function notifyScanDone(
  result: ScanResult,
  stats: SpendingStats | null
): Promise<void> {
  const locale = await getResolvedLocale();
  const title = t(
    locale,
    result.phase === 'done' ? 'notifScanDone' : 'notifScanEnded'
  );
  let msg = result.message;
  if (result.phase === 'done' && stats) {
    msg = t(
      locale,
      'notifScanDoneMsg',
      result.orderCount,
      formatVnd(stats.totalSpent, locale)
    );
  } else if (result.phase === 'error') {
    msg =
      result.orderCount > 0
        ? t(locale, 'notifScanErrorPartial', result.orderCount)
        : t(locale, 'notifScanErrorFull', result.message);
  }
  chrome.notifications.create('shopee-statics-scan-done', {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icon/128.png'),
    title,
    message: msg,
  });
}

async function checkBudgetThreshold(stats: SpendingStats): Promise<void> {
  const [budget, alertState, locale] = await Promise.all([
    getSetting('monthlyBudget'),
    getSetting('budgetAlertState'),
    getResolvedLocale(),
  ]);
  if (!budget || budget <= 0) return;

  const monthKey = monthKeyFromDate(new Date());
  const spent = getCurrentMonthSpend(stats);
  const pct = (spent / budget) * 100;
  const sameMonth = alertState && alertState.monthKey === monthKey;
  const fired = sameMonth ? [...alertState.firedThresholds] : [];

  const nextThreshold =
    pct >= 100 && !fired.includes(100)
      ? 100
      : pct >= 80 && !fired.includes(80)
      ? 80
      : null;

  if (nextThreshold === null) {
    if (!sameMonth) {
      await setSetting('budgetAlertState', { monthKey, firedThresholds: fired });
    }
    return;
  }

  const title = t(
    locale,
    nextThreshold === 100 ? 'notifBudget100Title' : 'notifBudget80Title'
  );
  const message =
    nextThreshold === 100
      ? t(
          locale,
          'notifBudget100Msg',
          formatVnd(spent, locale),
          formatVnd(spent - budget, locale)
        )
      : t(
          locale,
          'notifBudget80Msg',
          formatVnd(spent, locale),
          formatVnd(budget, locale)
        );

  chrome.notifications.create(`shopee-statics-budget-${nextThreshold}`, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icon/128.png'),
    title,
    message,
  });

  fired.push(nextThreshold);
  await setSetting('budgetAlertState', { monthKey, firedThresholds: fired });
  emitEvent({
    kind: 'budgetAlert',
    alert: { threshold: nextThreshold, spent, budget, monthKey },
  });
}

chrome.notifications.onClicked.addListener((notifId) => {
  if (handlePriceWatchNotificationClick(notifId)) return;
  if (
    notifId === 'shopee-statics-scan-done' ||
    notifId.startsWith('shopee-statics-budget-')
  ) {
    void chrome.notifications.clear(notifId);
  }
});

setOffscreenCooldownEmitter(emitEvent);
initPriceWatchAlarms(emitEvent);
void syncPriceWatchAlarm().catch(() => {});

function arraysEqual(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((v, idx) => v === b[idx]);
}

async function handleMessage(
  type: keyof MessagePayloads,
  data: unknown,
  senderTabId?: number
): Promise<unknown> {
  switch (type) {
    case 'keepalive':
      return { ok: true };
    case 'getAntiCaptchaState':
      return getAntiCaptchaState();
    case 'clearAntiCaptchaCooldown': {
      const next = await clearAntiCaptchaCooldown();
      emitEvent({ kind: 'captcha/cooldown', state: next });
      return next;
    }
    case 'checkStatus':
      return refreshConnection();
    case 'recheckStatus': {
      const ok = await probeSessionViaOrderApi().catch(() => false);
      const next: ConnectionStatus = ok
        ? { connected: true, url: 'https://shopee.vn/' }
        : { connected: false };
      if (ok) {
        void hasOffscreenDocument()
          .then((exists) => (exists ? reloadOffscreen() : Promise.resolve()))
          .then(() => waitForAccount(3000, true))
          .then(() => refreshConnection())
          .catch(() => {});
      }
      return broadcastConnection(next);
    }
    case 'focusShopeeTab':
      return openShopeeLoginTab();
    case 'getUserProfile':
      return getUserProfile(false, senderTabId);
    case 'getSessionHealth':
      return inspectShopeeCookies();
    case 'getApiSamples':
      return getApiSamples();
    case 'fetchAPI':
      return fetchApiViaOffscreen(data as FetchApiRequest);
    case 'abortAll':
      await abortAllOffscreen();
      return { ok: true };
    case 'getWidgetData': {
      const [cached, budget] = await Promise.all([
        loadPrecomputedStats(),
        getSetting('monthlyBudget'),
      ]);
      return {
        monthlySpend: getCurrentMonthSpend(cached?.stats ?? null),
        budget,
        scannedAt: cached?.scannedAt ?? null,
        hasData: cached !== null,
      };
    }
    case 'addPriceWatch': {
      const { url, targetPrice } = data as {
        url: string;
        targetPrice?: number | null;
      };
      return addPriceWatchByUrl(url, targetPrice, senderTabId);
    }
    case 'removePriceWatch': {
      const { shopId, itemId } = data as { shopId: number; itemId: number };
      await removePriceWatchItem(shopId, itemId);
      return { ok: true };
    }
    case 'listPriceWatches':
      return listPriceWatches();
    case 'getPriceWatch': {
      const { shopId, itemId } = data as { shopId: number; itemId: number };
      return getPriceWatch(shopId, itemId);
    }
    case 'setPriceWatchTarget': {
      const { shopId, itemId, targetPrice } = data as {
        shopId: number;
        itemId: number;
        targetPrice: number | null;
      };
      const watch = await updatePriceWatchTarget(shopId, itemId, targetPrice);
      return { ok: watch !== null, watch };
    }
    case 'getPriceHistory': {
      const { shopId, itemId } = data as { shopId: number; itemId: number };
      return getPriceHistory(shopId, itemId);
    }
    case 'recheckPriceWatch': {
      const { shopId, itemId } = data as { shopId: number; itemId: number };
      return recheckSinglePriceWatch(shopId, itemId);
    }
    case 'checkPriceWatchesNow':
      return checkAllPriceWatches(emitEvent);
    case 'getProductInsights': {
      const payload = data as {
        url: string;
        domSnapshot?: DomProductSnapshot;
        passiveOnly?: boolean;
      };
      return getProductInsights(
        payload.url,
        senderTabId,
        payload.domSnapshot,
        Boolean(payload.passiveOnly)
      );
    }
    case 'findBetterPrices':
      return findBetterPrices({
        ...(data as {
          title: string;
          itemId: number;
          shopId?: number;
          currentPrice: number;
          categoryId?: number;
          brand?: string;
          model?: string;
          mode?: 'compare' | 'related' | 'price_asc';
        }),
        preferredTabId: senderTabId,
      });
    case 'getAffiliateConfig':
      return getAffiliateConfig(Boolean((data as { force?: boolean } | undefined)?.force));
    case 'getAffiliateRecommendations':
      return fetchAffiliateRecommendations(
        data as Parameters<typeof fetchAffiliateRecommendations>[0]
      );
    case 'openAffiliateOffer':
      return openAffiliateOfferLink(
        data as { offerId: string; sourceCode: string }
      );
    case 'getGridBadgesData':
      return getGridBadgesData();
    case 'startScan': {
      if (activeOrderScan) {
        return { started: false, reason: 'already_scanning' };
      }
      const { listTypes, forceFull } = data as {
        listTypes: number[];
        forceFull?: boolean;
      };
      if (forceFull) {
        await clearOrdersAndCache();
      }
      const [cachedOrders, checkpoint] = await Promise.all([
        forceFull ? Promise.resolve([]) : getAllOrders(),
        forceFull ? Promise.resolve(null) : loadCheckpoint(),
      ]);
      const resumeFrom =
        checkpoint && arraysEqual(checkpoint.listTypes, listTypes)
          ? {
              startListTypeIndex: checkpoint.currentListTypeIndex,
              startOffset: checkpoint.currentOffset,
            }
          : undefined;

      lastResult = null;
      activeOrderScan = startOrderScanJob({
        listTypes,
        cachedOrders,
        resumeFrom,
        onProgress(progress) {
          lastProgress = progress;
          emitEvent({ kind: 'scan/progress', progress });
        },
        async onComplete(result, stats, orders) {
          activeOrderScan = null;
          lastProgress = null;
          lastResult = result;
          if (stats) {
            const profile = await getUserProfile(true);
            await saveScanResult(
              stats,
              orders,
              profile.ok ? profile.userId : null
            );
            await checkBudgetThreshold(stats);
          }
          emitEvent({ kind: 'scan/result', result });
          if (result.errorCode === 'LOGIN_REQUIRED') {
            await clearShopeeAccount().catch(() => {});
            if (await hasOffscreenDocument()) {
              await reloadOffscreen().catch(() => {});
            }
            await refreshConnection();
          }
          if (eventPorts.size === 0) {
            await notifyScanDone(result, stats);
          }
        },
      });
      return { started: true };
    }
    case 'abortScan': {
      activeOrderScan?.abort();
      return { ok: true };
    }
    case 'startReviewScan': {
      if (activeReviewScan) {
        activeReviewScan.abort();
        activeReviewScan = null;
      }
      const opts = data as ReviewScanOptions;
      const parsed = parseProductUrl(opts.url);
      if (!parsed) {
        return { started: false, reason: 'invalid_url' };
      }
      activeReviewScan = startReviewScanJob({
        shopId: parsed.shopId,
        itemId: parsed.itemId,
        starFilter: opts.starFilter,
        needsMedia: opts.needsMedia,
        needsComment: opts.needsComment,
        pageUrl: opts.url,
        maxPages: opts.maxPages,
        starFilters: opts.starFilters,
        proAnalyze: opts.proAnalyze,
        preferredTabId: senderTabId,
        onProgress(progress) {
          const ev: RuntimeEvent = { kind: 'reviewScan/progress', progress };
          emitEvent(ev);
          pushEventToTab(senderTabId, ev);
        },
        onComplete(result) {
          activeReviewScan = null;
          const ev: RuntimeEvent = { kind: 'reviewScan/result', result };
          emitEvent(ev);
          pushEventToTab(senderTabId, ev);
        },
      });
      return { started: true };
    }
    case 'abortReviewScan': {
      activeReviewScan?.abort();
      return { ok: true };
    }
    case 'openChatGptReviewAnalysis': {
      const payload = data as {
        title: string;
        noteContent: string;
        summaryCountsLine: string;
        fallbackUrl: string;
        truncatedForUrl: boolean;
        locale: Locale;
      };
      if (!payload.truncatedForUrl) {
        await chrome.tabs.create({ url: payload.fallbackUrl, active: true });
        return {
          ok: true,
          chatGptUrl: payload.fallbackUrl,
          provider: 'direct' as const,
        };
      }
      const uploaded = await uploadTempNote({
        title: payload.title,
        content: payload.noteContent,
      });
      if (uploaded.ok) {
        const chatGptUrl = buildChatGptNoteUrl({
          title: payload.title,
          summaryCountsLine: payload.summaryCountsLine,
          noteUrl: uploaded.noteUrl,
          locale: payload.locale,
        });
        await chrome.tabs.create({ url: chatGptUrl, active: true });
        return {
          ok: true,
          chatGptUrl,
          noteUrl: uploaded.noteUrl,
          provider: uploaded.provider,
        };
      }
      await chrome.tabs.create({ url: payload.fallbackUrl, active: true });
      return {
        ok: false,
        chatGptUrl: payload.fallbackUrl,
        provider: 'fallback' as const,
        error: uploaded.error,
      };
    }
    default:
      throw new Error(`Unknown message type: ${String(type)}`);
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;
  const env = message as Partial<RuntimeEnvelope>;
  if (env.__shopeeStatics !== true || typeof env.type !== 'string') return false;

  void handleMessage(env.type, env.data, sender.tab?.id)
    .then((res) => {
      try {
        sendResponse({ ok: true, res });
      } catch {
        // Channel closed (e.g., tab navigated into bfcache)
      }
    })
    .catch((err) => {
      try {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      } catch {
        // Channel closed
      }
    });
  return true;
});

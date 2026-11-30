import {
  MAX_PRICE_WATCH_ITEMS,
  PDP_GET_PC_API,
  PRICE_WATCH_ALARM,
  PRICE_WATCH_BATCH_LIMIT,
} from '../shared/constants';
import {
  calcDiscountPercent,
  formatRawVnd,
  parseProductUrl,
  shopeeProductUrl,
} from '../shared/format';
import { t } from '../shared/i18n';
import {
  appendPriceHistoryPoint,
  deletePriceWatch,
  getPriceWatch,
  getResolvedLocale,
  getSetting,
  listPriceWatches,
  priceWatchKey,
  putPriceWatch,
  putPriceWatches,
  watchSetting,
} from '../shared/storage';
import type { PriceWatchItem, RuntimeEvent } from '../shared/types';
import { getAntiCaptchaState } from './anti-captcha';
import { fetchApiSmart } from './offscreen-manager';

const NOTIF_PREFIX_RE = /^price-drop-(\d+)-(\d+)$/;

interface PdpModel {
  price?: number | null;
  price_before_discount?: number | null;
  is_clickable?: boolean | null;
  is_grayout?: boolean | null;
}

interface PdpPayload {
  error?: number | null;
  data?: {
    item?: {
      item_id?: number | null;
      shop_id?: number | null;
      title?: string | null;
      image?: string | null;
      price?: number | null;
      price_before_discount?: number | null;
      models?: PdpModel[] | null;
    } | null;
    product_price?: {
      price?: {
        single_value?: number | null;
      } | null;
      price_before_discount?: {
        single_value?: number | null;
      } | null;
    } | null;
  } | null;
}

function extractLowestPrice(data: NonNullable<PdpPayload['data']>): {
  price: number | null;
  originalPrice: number | null;
} {
  const single = data.product_price?.price?.single_value;
  const origSingle =
    data.product_price?.price_before_discount?.single_value ??
    data.item?.price_before_discount ??
    null;

  if (typeof single === 'number' && single > 0) {
    return {
      price: single,
      originalPrice:
        typeof origSingle === 'number' && origSingle > 0 ? origSingle : null,
    };
  }

  const item = data.item;
  if (!item) return { price: null, originalPrice: null };

  const availableModels = (item.models ?? []).filter(
    (m) =>
      typeof m.price === 'number' &&
      m.price > 0 &&
      m.is_grayout !== true &&
      m.is_clickable !== false
  );
  if (availableModels.length > 0) {
    let min = availableModels[0].price!;
    for (const m of availableModels) {
      if (m.price! < min) min = m.price!;
    }
    return {
      price: min,
      originalPrice:
        typeof origSingle === 'number' && origSingle > 0 ? origSingle : null,
    };
  }
  if (typeof item.price === 'number' && item.price > 0) {
    return {
      price: item.price,
      originalPrice:
        typeof origSingle === 'number' && origSingle > 0 ? origSingle : null,
    };
  }
  return { price: null, originalPrice: null };
}

function pdpUrl(shopId: number, itemId: number): string {
  return `${PDP_GET_PC_API}?item_id=${itemId}&shop_id=${shopId}&detail_level=0&tz_offset_in_minutes=420`;
}

async function fetchProductSnapshot(
  shopId: number,
  itemId: number,
  preferredTabId?: number
) {
  const res = await fetchApiSmart<PdpPayload>(
    {
      url: pdpUrl(shopId, itemId),
    },
    preferredTabId
  );
  if (!res.ok) {
    return { ok: false as const, error: res.error ?? 'Fetch failed', errorCode: res.errorCode };
  }
  const inner = res.data?.data;
  if (!inner || !inner.item) {
    return { ok: false as const, error: 'Empty product payload' };
  }
  const { price, originalPrice } = extractLowestPrice(inner);
  if (!price) {
    return { ok: false as const, error: 'NO_PRICE' };
  }
  return {
    ok: true as const,
    title: inner.item.title || `#${itemId}`,
    image: inner.item.image || '',
    price,
    originalPrice,
  };
}

export async function addPriceWatchByUrl(
  url: string,
  targetPrice?: number | null,
  preferredTabId?: number
): Promise<{ ok: boolean; watch?: PriceWatchItem; error?: string }> {
  const parsed = parseProductUrl(url);
  if (!parsed) return { ok: false, error: 'INVALID_URL' };

  const existing = await getPriceWatch(parsed.shopId, parsed.itemId);
  if (existing) {
    if (targetPrice !== undefined && targetPrice !== existing.targetPrice) {
      const updated = { ...existing, targetPrice };
      await putPriceWatch(updated);
      return { ok: true, watch: updated };
    }
    return { ok: true, watch: existing };
  }

  const snap = await fetchProductSnapshot(parsed.shopId, parsed.itemId, preferredTabId);
  if (!snap.ok) {
    return { ok: false, error: snap.error };
  }

  const now = Date.now();
  const item: PriceWatchItem = {
    key: priceWatchKey(parsed.shopId, parsed.itemId),
    itemId: parsed.itemId,
    shopId: parsed.shopId,
    title: snap.title,
    image: snap.image,
    basePrice: snap.price,
    targetPrice: targetPrice ?? null,
    addedAt: now,
    lastCheckedAt: now,
    lastCheckedPrice: snap.price,
    lastAlertedPrice: null,
  };
  await Promise.all([
    putPriceWatch(item),
    appendPriceHistoryPoint(parsed.shopId, parsed.itemId, snap.price, snap.originalPrice),
  ]);
  return { ok: true, watch: item };
}

export async function removePriceWatchItem(
  shopId: number,
  itemId: number
): Promise<void> {
  await deletePriceWatch(shopId, itemId);
}

export async function recheckSinglePriceWatch(
  shopId: number,
  itemId: number
): Promise<{ ok: boolean; watch?: PriceWatchItem; error?: string }> {
  const existing = await getPriceWatch(shopId, itemId);
  if (!existing) return { ok: false, error: 'NOT_FOUND' };

  const snap = await fetchProductSnapshot(shopId, itemId);
  if (!snap.ok) {
    return {
      ok: false,
      error: snap.errorCode === 'NO_SESSION' ? 'NO_SESSION' : snap.error,
    };
  }
  const updated: PriceWatchItem = {
    ...existing,
    title: snap.title || existing.title,
    image: snap.image || existing.image,
    lastCheckedAt: Date.now(),
    lastCheckedPrice: snap.price,
  };
  await Promise.all([
    putPriceWatch(updated),
    appendPriceHistoryPoint(shopId, itemId, snap.price, snap.originalPrice),
  ]);
  return { ok: true, watch: updated };
}

async function notifyPriceDrop(
  item: PriceWatchItem,
  newPrice: number,
  hitTarget: boolean
): Promise<void> {
  const locale = await getResolvedLocale();
  const discount = calcDiscountPercent(item.basePrice, newPrice);
  const title = t(locale, 'priceWatchDropNotifTitle');
  const msg =
    hitTarget && item.targetPrice
      ? t(
          locale,
          'pwTargetNotifMsg',
          item.title,
          formatRawVnd(item.targetPrice, locale),
          formatRawVnd(newPrice, locale)
        )
      : t(
          locale,
          'priceWatchDropNotifMsg',
          item.title,
          formatRawVnd(newPrice, locale),
          formatRawVnd(item.basePrice, locale),
          discount
        );
  chrome.notifications.create(`price-drop-${item.shopId}-${item.itemId}`, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icon/128.png'),
    title,
    message: msg,
  });
}

function randomDelay(minMs: number, maxMs: number): Promise<void> {
  const ms = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
  return new Promise((r) => setTimeout(r, ms));
}

export async function checkAllPriceWatches(
  emit: (event: RuntimeEvent) => void
): Promise<{ checked: number; drops: number; error?: string }> {
  const enabled = await getSetting('priceWatchEnabled');
  if (!enabled) return { checked: 0, drops: 0 };

  const cd = await getAntiCaptchaState();
  if (cd.active) {
    return { checked: 0, drops: 0, error: cd.reasonCode ?? 'FORBIDDEN' };
  }

  const all = await listPriceWatches();
  if (all.length === 0) return { checked: 0, drops: 0 };

  // Check oldest-refreshed items first in small batches to avoid tripping Shopee anti-bot
  const sorted = [...all]
    .slice(0, MAX_PRICE_WATCH_ITEMS)
    .sort((a, b) => a.lastCheckedAt - b.lastCheckedAt);
  const batch = sorted.slice(0, PRICE_WATCH_BATCH_LIMIT);
  const dirty: PriceWatchItem[] = [];
  let checked = 0;
  let drops = 0;

  for (let i = 0; i < batch.length; i++) {
    const item = batch[i];
    const snap = await fetchProductSnapshot(item.shopId, item.itemId);
    if (!snap.ok) {
      if (snap.errorCode === 'NO_SESSION') {
        await putPriceWatches(dirty);
        return { checked, drops, error: 'NO_SESSION' };
      }
      if (
        snap.errorCode === 'FORBIDDEN' ||
        snap.errorCode === 'RATE_LIMIT' ||
        snap.errorCode === 'AUTH' ||
        snap.errorCode === 'LOGIN_REQUIRED'
      ) {
        await putPriceWatches(dirty);
        return { checked, drops, error: snap.errorCode };
      }
      continue;
    }

    checked++;
    await appendPriceHistoryPoint(
      item.shopId,
      item.itemId,
      snap.price,
      snap.originalPrice
    ).catch(() => {});

    const updated: PriceWatchItem = {
      ...item,
      title: snap.title || item.title,
      image: snap.image || item.image,
      lastCheckedAt: Date.now(),
      lastCheckedPrice: snap.price,
    };

    const hitTarget =
      typeof item.targetPrice === 'number' &&
      item.targetPrice > 0 &&
      snap.price <= item.targetPrice;
    const isLowerThanBase = snap.price < item.basePrice;
    const isNewLowestAlert =
      item.lastAlertedPrice === null || snap.price < item.lastAlertedPrice;

    if ((hitTarget || isLowerThanBase) && isNewLowestAlert) {
      updated.lastAlertedPrice = snap.price;
      drops++;
      await notifyPriceDrop(updated, snap.price, hitTarget);
      emit({
        kind: 'priceDrop',
        drop: {
          itemId: item.itemId,
          shopId: item.shopId,
          oldPrice: item.basePrice,
          newPrice: snap.price,
          detectedAt: updated.lastCheckedAt,
        },
      });
    }

    dirty.push(updated);
    if (dirty.length >= 10) {
      await putPriceWatches(dirty);
      dirty.length = 0;
    }
    if (i < batch.length - 1) {
      await randomDelay(2600, 4400);
    }
  }

  if (dirty.length > 0) {
    await putPriceWatches(dirty);
  }

  return { checked, drops };
}

export async function syncPriceWatchAlarm(): Promise<void> {
  const [enabled, hours] = await Promise.all([
    getSetting('priceWatchEnabled'),
    getSetting('priceWatchIntervalHours'),
  ]);
  await chrome.alarms.clear(PRICE_WATCH_ALARM);
  if (!enabled) return;
  const minutes = Math.max(60, hours * 60);
  chrome.alarms.create(PRICE_WATCH_ALARM, {
    periodInMinutes: minutes,
    delayInMinutes: minutes,
  });
}

export function initPriceWatchAlarms(emit: (event: RuntimeEvent) => void): void {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === PRICE_WATCH_ALARM) {
      void checkAllPriceWatches(emit).catch(() => {});
    }
  });
  watchSetting('priceWatchEnabled', () => {
    void syncPriceWatchAlarm();
  });
  watchSetting('priceWatchIntervalHours', () => {
    void syncPriceWatchAlarm();
  });
}

export function handlePriceWatchNotificationClick(notifId: string): boolean {
  const match = NOTIF_PREFIX_RE.exec(notifId);
  if (!match) return false;
  const shopId = Number(match[1]);
  const itemId = Number(match[2]);
  if (!Number.isFinite(shopId) || !Number.isFinite(itemId)) return false;
  void chrome.tabs.create({ url: shopeeProductUrl(shopId, itemId) });
  void chrome.notifications.clear(notifId);
  return true;
}
